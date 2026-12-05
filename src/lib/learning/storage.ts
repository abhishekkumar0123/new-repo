import type { SupabaseClient } from "@supabase/supabase-js";
import { learningStateSchema } from "./schema";
import { EMPTY_LEARNING_STATE } from "./stats";
import type { LearningState } from "./types";

const STORAGE_KEY = "security-learning:state:v1";
const MAX_LESSONS = 200;
const MAX_ATTEMPTS = 500;
const MAX_LABS = 100;
const MAX_PLANNERS = 20;
const MAX_GOALS = 100;
const MAX_DATES = 400;

export const HIDDEN_LEARNING_STORAGE_MESSAGE =
  "Study progress is private to this browser unless you sign in to a site account. This hub tracks learning only; it does not verify certifications or academic records.";

export function createLearningId() {
  const webCrypto = typeof globalThis !== "undefined" ? globalThis.crypto : null;
  if (webCrypto && typeof webCrypto.randomUUID === "function") {
    return webCrypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (webCrypto && typeof webCrypto.getRandomValues === "function") {
    webCrypto.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function dedupeByKey<T>(items: T[], key: (item: T) => string, limit: number): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const item of items) {
    const value = key(item);
    if (!value || seen.has(value)) continue;
    seen.add(value);
    result.push(item);
    if (result.length >= limit) break;
  }
  return result;
}

export function normalizeLearningState(state: LearningState): LearningState {
  return {
    lessonProgress: dedupeByKey(
      state.lessonProgress,
      (item) => item.lessonId,
      MAX_LESSONS,
    ),
    quizAttempts: dedupeByKey(
      state.quizAttempts.slice().sort(
        (a, b) => Date.parse(b.completedAt) - Date.parse(a.completedAt),
      ),
      (item) => item.id,
      MAX_ATTEMPTS,
    ),
    labProgress: dedupeByKey(
      state.labProgress,
      (item) => item.labId,
      MAX_LABS,
    ),
    planners: dedupeByKey(
      state.planners.slice().sort(
        (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
      ),
      (item) => item.id,
      MAX_PLANNERS,
    ),
    goals: dedupeByKey(state.goals, (item) => item.id, MAX_GOALS),
    activityDates: Array.from(new Set(state.activityDates)).sort().slice(-MAX_DATES),
  };
}

export function readLocalState(): LearningState {
  if (typeof window === "undefined") return EMPTY_LEARNING_STATE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY_LEARNING_STATE;
    const parsed = learningStateSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return EMPTY_LEARNING_STATE;
    return normalizeLearningState(parsed.data);
  } catch {
    return EMPTY_LEARNING_STATE;
  }
}

export function writeLocalState(state: LearningState): string | null {
  if (typeof window === "undefined") return "Browser storage is unavailable.";
  try {
    const normalized = learningStateSchema.parse(normalizeLearningState(state));
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
    return null;
  } catch {
    return "Could not save to this browser's local storage. Changes remain in this session only.";
  }
}

export function clearLocalState() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage may be blocked; nothing else to do here.
  }
}

export async function getAuthenticatedUser(supabase: SupabaseClient) {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  return data.user;
}

function rowObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

export async function loadRemoteState(
  supabase: SupabaseClient,
  userId: string,
): Promise<LearningState | null> {
  const { data, error } = await supabase
    .from("learning_hub_state")
    .select("payload")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const object = rowObject(data);
  if (!object) return null;
  const parsed = learningStateSchema.safeParse(object.payload);
  if (!parsed.success) return null;
  return normalizeLearningState(parsed.data);
}

export async function upsertRemoteState(
  supabase: SupabaseClient,
  userId: string,
  state: LearningState,
) {
  const parsed = learningStateSchema.safeParse(normalizeLearningState(state));
  if (!parsed.success) throw new Error("Learning state failed validation before sync.");
  const { error } = await supabase.from("learning_hub_state").upsert(
    {
      id: userId,
      user_id: userId,
      payload: parsed.data,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" },
  );
  if (error) throw new Error(error.message);
}

/**
 * Remote state is authoritative after sign-in. This avoids resurrecting
 * progress that may have been intentionally cleared on another device.
 */
export function mergeRemoteState(
  _local: LearningState,
  remote: LearningState | null,
): LearningState {
  return remote ? normalizeLearningState(remote) : _local;
}
