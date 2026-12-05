export type UniverseZoneId =
  | "core"
  | "network"
  | "threat"
  | "vulnerabilities"
  | "operations"
  | "laboratory";

export interface UniverseZone {
  id: UniverseZoneId;
  index: string;
  title: string;
  shortTitle: string;
  subtitle: string;
  description: string;
  route: string;
  routeLabel: string;
  position: [number, number, number];
  color: string;
  accent: string;
  stats: [string, string][];
}

export const UNIVERSE_ZONES: UniverseZone[] = [
  {
    id: "core", index: "A", title: "Digital Core",
    shortTitle: "Core",
    subtitle: "Central command architecture",
    description: "The central nexus coordinating routes through the digital universe.",
    route: "/", routeLabel: "Enter portfolio",
    position: [0, 0, 0], color: "#00ff91", accent: "#58d7f7",
    stats: [["SYSTEM", "ONLINE"], ["ZONES", "06"], ["MODE", "EXPLORE"]],
  },
  {
    id: "network", index: "B", title: "Network Universe",
    shortTitle: "Network",
    subtitle: "Topology and data pathways",
    description: "Explore connected infrastructure, services, nodes, and defensive network telemetry.",
    route: "/network-topology", routeLabel: "Open topology",
    position: [-12, 2.5, -5], color: "#58d7f7", accent: "#00ff91",
    stats: [["VIEW", "TOPOLOGY"], ["MODE", "NETWORK"], ["SOURCE", "LOCAL"]],
  },
  {
    id: "threat", index: "C", title: "Threat Intelligence",
    shortTitle: "Threats",
    subtitle: "Indicators and intelligence",
    description: "Navigate threat indicators and enter the existing intelligence research workspace.",
    route: "/threat-intelligence", routeLabel: "Open threat intel",
    position: [10, 3, -8], color: "#ff7b72", accent: "#58d7f7",
    stats: [["VIEW", "GLOBE"], ["MODE", "ANALYSIS"], ["SOURCE", "PROXY"]],
  },
  {
    id: "vulnerabilities", index: "D", title: "Vulnerability Research",
    shortTitle: "CVEs",
    subtitle: "Exposure and severity",
    description: "Inspect CVE objects and navigate to the CVE and known-exploited-vulnerability tools.",
    route: "/vulnerabilities", routeLabel: "Open CVE explorer",
    position: [-9, -3.5, 8], color: "#ffca8a", accent: "#ff7b72",
    stats: [["VIEW", "CVE GRID"], ["MODE", "RESEARCH"], ["SOURCE", "PUBLIC"]],
  },
  {
    id: "operations", index: "E", title: "Security Operations",
    shortTitle: "SOC",
    subtitle: "Alerts and incident streams",
    description: "Enter the security operations environment and continue into interactive SOC simulations.",
    route: "/soc-simulator", routeLabel: "Open SOC simulator",
    position: [12, -2.5, 7], color: "#00ff91", accent: "#58d7f7",
    stats: [["VIEW", "EVENTS"], ["MODE", "SIMULATION"], ["SOURCE", "FICTIONAL"]],
  },
  {
    id: "laboratory", index: "F", title: "Experimental Laboratory",
    shortTitle: "Lab",
    subtitle: "Procedural visual systems",
    description: "A creative laboratory for future physics, shaders, liquid, particles, and motion experiments.",
    route: "/security-learning", routeLabel: "Open learning lab",
    position: [0, 7, 9], color: "#b8a3ff", accent: "#58d7f7",
    stats: [["VIEW", "PROCEDURAL"], ["MODE", "LAB"], ["STATUS", "ACTIVE"]],
  },
];
