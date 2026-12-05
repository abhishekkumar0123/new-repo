/**
 * Part 17 — deterministic fictional sample captures.
 *
 * The bytes below are generated at runtime, not pasted from a real network.
 * Every address is from a private, loopback, or RFC 5737 documentation range.
 */

import type { CaptureFormat } from "./types";

export const SAMPLE_PCAP_FILENAME = "network-lab-simulated.pcap";
export const SAMPLE_PCAPNG_FILENAME = "network-lab-simulated.pcapng";
export const SAMPLE_CAPTURE_LABEL = "SIMULATED LAB CAPTURE";
export const SAMPLE_CAPTURE_NOTE =
  "Generated locally from fictional events. This is not live monitoring and contains no real credentials or external traffic.";

const BASE_EPOCH_SECONDS = Math.floor(Date.UTC(2026, 10, 26, 10, 0, 0) / 1000);
const CLIENT_MAC = [0x02, 0x5a, 0x18, 0x0a, 0x10, 0x17];
const SERVER_MAC = [0x02, 0x5a, 0x18, 0x0a, 0x20, 0x01];
const GATEWAY_MAC = [0x02, 0x5a, 0x18, 0x0a, 0x00, 0x01];
const SCANNER_MAC = [0x02, 0x5a, 0x18, 0x0a, 0x10, 0x77];

class ByteWriter {
  private readonly chunks: number[] = [];

  u8(value: number): this {
    this.chunks.push(value & 0xff);
    return this;
  }

  u16(value: number, littleEndian = true): this {
    const normalized = value & 0xffff;
    if (littleEndian) {
      this.chunks.push(normalized & 0xff, (normalized >> 8) & 0xff);
    } else {
      this.chunks.push((normalized >> 8) & 0xff, normalized & 0xff);
    }
    return this;
  }

  u32(value: number, littleEndian = true): this {
    const normalized = value >>> 0;
    if (littleEndian) {
      this.chunks.push(normalized & 0xff, (normalized >>> 8) & 0xff, (normalized >>> 16) & 0xff, (normalized >>> 24) & 0xff);
    } else {
      this.chunks.push((normalized >>> 24) & 0xff, (normalized >>> 16) & 0xff, (normalized >>> 8) & 0xff, normalized & 0xff);
    }
    return this;
  }

  u64LowHigh(low: number, high: number, littleEndian = true): this {
    if (littleEndian) return this.u32(low, true).u32(high, true);
    return this.u32(high, false).u32(low, false);
  }

  bytes(values: ArrayLike<number>): this {
    for (let index = 0; index < values.length; index += 1) this.chunks.push(values[index] & 0xff);
    return this;
  }

  zeros(count: number): this {
    for (let index = 0; index < count; index += 1) this.chunks.push(0);
    return this;
  }

  ascii(value: string): this {
    for (let index = 0; index < value.length; index += 1) this.chunks.push(value.charCodeAt(index) & 0x7f);
    return this;
  }

  toBytes(): Uint8Array {
    return new Uint8Array(this.chunks);
  }

  get length(): number {
    return this.chunks.length;
  }
}

function ipParts(ip: string): number[] {
  return ip.split(".").map((part) => Number.parseInt(part, 10) & 0xff);
}

function concat(...arrays: Uint8Array[]): Uint8Array {
  const total = arrays.reduce((sum, array) => sum + array.length, 0);
  const result = new Uint8Array(total);
  let offset = 0;
  for (const array of arrays) {
    result.set(array, offset);
    offset += array.length;
  }
  return result;
}

function ethernet(destination: number[], source: number[], ethertype: number, payload: Uint8Array): Uint8Array {
  return new ByteWriter().bytes(destination).bytes(source).u16(ethertype, false).bytes(payload).toBytes();
}

function ipv4(source: string, destination: string, protocol: number, payload: Uint8Array, identification = 0x1a2b): Uint8Array {
  return new ByteWriter()
    .u8(0x45)
    .u8(0)
    .u16(20 + payload.length, false)
    .u16(identification, false)
    .u16(0, false)
    .u8(64)
    .u8(protocol)
    .u16(0, false)
    .bytes(ipParts(source))
    .bytes(ipParts(destination))
    .bytes(payload)
    .toBytes();
}

const TCP_FLAGS = { fin: 0x01, syn: 0x02, rst: 0x04, psh: 0x08, ack: 0x10 } as const;
type TcpFlagName = keyof typeof TCP_FLAGS;

function tcp(
  source: string,
  destination: string,
  sourcePort: number,
  destinationPort: number,
  flags: TcpFlagName[],
  payload: Uint8Array,
  sequence = 1000,
  acknowledgement = 0,
  identification = 0x1a2b,
): Uint8Array {
  const flagByte = flags.reduce((sum, flag) => sum | TCP_FLAGS[flag], 0);
  const header = new ByteWriter()
    .u16(sourcePort, false)
    .u16(destinationPort, false)
    .u32(sequence, false)
    .u32(acknowledgement, false)
    .u8(5 << 4)
    .u8(flagByte)
    .u16(64240, false)
    .u16(0, false)
    .u16(0, false)
    .toBytes();
  return ipv4(source, destination, 6, concat(header, payload), identification);
}

function udp(
  source: string,
  destination: string,
  sourcePort: number,
  destinationPort: number,
  payload: Uint8Array,
  identification = 0x2b3c,
): Uint8Array {
  const header = new ByteWriter()
    .u16(sourcePort, false)
    .u16(destinationPort, false)
    .u16(8 + payload.length, false)
    .u16(0, false)
    .toBytes();
  return ipv4(source, destination, 17, concat(header, payload), identification);
}

function icmpEcho(source: string, destination: string, identifier: number, payloadBytes = 32): Uint8Array {
  const payload = new ByteWriter().u16(identifier, false).u16(1, false).bytes(new Uint8Array(payloadBytes).fill(0x41)).toBytes();
  const header = new ByteWriter().u8(8).u8(0).u16(0, false).bytes(payload).toBytes();
  return ipv4(source, destination, 1, header, 0x3c4d);
}

function icmpReply(source: string, destination: string, identifier: number, payloadBytes = 32): Uint8Array {
  const payload = new ByteWriter().u16(identifier, false).u16(1, false).bytes(new Uint8Array(payloadBytes).fill(0x42)).toBytes();
  const header = new ByteWriter().u8(0).u8(0).u16(0, false).bytes(payload).toBytes();
  return ipv4(source, destination, 1, header, 0x3c4e);
}

function arpRequest(sourceIp: string, targetIp: string): Uint8Array {
  return new ByteWriter()
    .u16(1, false)
    .u16(0x0800, false)
    .u8(6)
    .u8(4)
    .u16(1, false)
    .bytes(CLIENT_MAC)
    .bytes(ipParts(sourceIp))
    .bytes([0, 0, 0, 0, 0, 0])
    .bytes(ipParts(targetIp))
    .toBytes();
}

function arpReply(sourceIp: string, targetIp: string): Uint8Array {
  return new ByteWriter()
    .u16(1, false)
    .u16(0x0800, false)
    .u8(6)
    .u8(4)
    .u16(2, false)
    .bytes(SERVER_MAC)
    .bytes(ipParts(sourceIp))
    .bytes(CLIENT_MAC)
    .bytes(ipParts(targetIp))
    .toBytes();
}

function encodeDnsName(domain: string): Uint8Array {
  const writer = new ByteWriter();
  for (const label of domain.split(".")) {
    if (!label) continue;
    writer.u8(label.length).ascii(label);
  }
  return writer.u8(0).toBytes();
}

function dnsQuery(transactionId: number, domain: string): Uint8Array {
  return new ByteWriter()
    .u16(transactionId, false)
    .u16(0x0100, false)
    .u16(1, false)
    .u16(0, false)
    .u16(0, false)
    .u16(0, false)
    .bytes(encodeDnsName(domain))
    .u16(1, false)
    .u16(1, false)
    .toBytes();
}

function dnsResponse(transactionId: number, domain: string, answerIp?: string): Uint8Array {
  const hasAnswer = Boolean(answerIp);
  return new ByteWriter()
    .u16(transactionId, false)
    .u16(hasAnswer ? 0x8180 : 0x8183, false)
    .u16(1, false)
    .u16(hasAnswer ? 1 : 0, false)
    .u16(0, false)
    .u16(0, false)
    .bytes(encodeDnsName(domain))
    .u16(1, false)
    .u16(1, false)
    .bytes(
      hasAnswer
        ? new ByteWriter()
            .u16(0xc00c, false)
            .u16(1, false)
            .u16(1, false)
            .u32(60, false)
            .u16(4, false)
            .bytes(ipParts(answerIp || "0.0.0.0"))
            .toBytes()
        : new Uint8Array(0),
    )
    .toBytes();
}

function httpRequest(path: string): Uint8Array {
  return new ByteWriter()
    .ascii(
      `GET ${path} HTTP/1.1\r\n` +
        "Host: portal.example-lab.test\r\n" +
        "User-Agent: LabCaptureGenerator/1.0\r\n" +
        "Authorization: Basic LAB-SIMULATED-TOKEN\r\n" +
        "Accept: text/html\r\n\r\n",
    )
    .toBytes();
}

function httpResponse(): Uint8Array {
  return new ByteWriter()
    .ascii(
      "HTTP/1.1 200 OK\r\n" +
        "Server: LabWeb/1.0\r\n" +
        "Content-Type: text/html\r\n" +
        "Content-Length: 32\r\n\r\n" +
        "<html>simulated lab page</html>\r\n",
    )
    .toBytes();
}

function tlsClientHello(serverName: string, seed: number): Uint8Array {
  const host = new ByteWriter().ascii(serverName).toBytes();
  const nameEntry = new ByteWriter().u8(0).u16(host.length, false).bytes(host).toBytes();
  const sniList = concat(new ByteWriter().u16(nameEntry.length, false).toBytes(), nameEntry);
  const sniExtension = concat(new ByteWriter().u16(0, false).u16(sniList.length, false).toBytes(), sniList);
  const extensions = sniExtension;
  const randomBytes = new Uint8Array(32);
  for (let index = 0; index < randomBytes.length; index += 1) randomBytes[index] = (seed * 17 + index * 31) & 0xff;
  const body = new ByteWriter()
    .u16(0x0303, false)
    .bytes(randomBytes)
    .u8(0)
    .u16(4, false)
    .u16(0x1301, false)
    .u16(0x1302, false)
    .u8(1)
    .u8(0)
    .u16(extensions.length, false)
    .bytes(extensions)
    .toBytes();
  const handshake = new ByteWriter()
    .u8(1)
    .u8((body.length >> 16) & 0xff)
    .u8((body.length >> 8) & 0xff)
    .u8(body.length & 0xff)
    .bytes(body)
    .toBytes();
  return concat(new ByteWriter().u8(22).u16(0x0301, false).u16(handshake.length, false).toBytes(), handshake);
}

function tlsServerHello(seed: number): Uint8Array {
  const randomBytes = new Uint8Array(32);
  for (let index = 0; index < randomBytes.length; index += 1) randomBytes[index] = (seed * 23 + index * 11) & 0xff;
  const body = new ByteWriter()
    .u16(0x0303, false)
    .bytes(randomBytes)
    .u8(0)
    .u16(0x1301, false)
    .u8(0)
    .toBytes();
  const handshake = new ByteWriter()
    .u8(2)
    .u8((body.length >> 16) & 0xff)
    .u8((body.length >> 8) & 0xff)
    .u8(body.length & 0xff)
    .bytes(body)
    .toBytes();
  return concat(new ByteWriter().u8(22).u16(0x0303, false).u16(handshake.length, false).toBytes(), handshake);
}

function tlsApplicationData(size: number, seed: number): Uint8Array {
  const payload = new Uint8Array(size);
  for (let index = 0; index < size; index += 1) payload[index] = (seed + index) & 0xff;
  return concat(new ByteWriter().u8(23).u16(0x0303, false).u16(size, false).toBytes(), payload);
}

function dhcpPacket(operation: number, messageType: number, transactionId: number): Uint8Array {
  const yiaddr = operation === 2 ? "192.168.10.50" : "0.0.0.0";
  const serverIp = operation === 2 ? "192.168.10.1" : "0.0.0.0";
  const writer = new ByteWriter()
    .u8(operation)
    .u8(1)
    .u8(6)
    .u8(0)
    .u32(transactionId, false)
    .u16(0, false)
    .u16(0, false)
    .bytes(ipParts("0.0.0.0"))
    .bytes(ipParts(yiaddr))
    .bytes(ipParts(serverIp))
    .bytes(ipParts("0.0.0.0"))
    .bytes(CLIENT_MAC)
    .zeros(10)
    .zeros(64)
    .zeros(128)
    .u32(0x63825363, false)
    .u8(53)
    .u8(1)
    .u8(messageType)
    .u8(12)
    .u8(10)
    .ascii("lab-client-01")
    .u8(54)
    .u8(4)
    .bytes(ipParts(serverIp))
    .u8(51)
    .u8(4)
    .u32(3600, false)
    .u8(255);
  return writer.toBytes();
}

interface SamplePacket {
  frame: Uint8Array;
  epoch: number;
  originalLength: number;
}

const RANDOM_LABELS = [
  "a91kd8s0m3q7vnx2p5r8t1w6z4",
  "b72ns9d4x1k8vq3m6r0t5y2w7",
  "c38mt6p2j9s1v7x4k0q5n8r3",
  "d40qv7n5k2p8x1m9s3w6t0y4",
  "e51rw8k6n3q9y2t0p4x7m1s5",
  "f62sx9l7o4r0z3q1y5n8t2p6",
];

function buildSamplePackets(): SamplePacket[] {
  const packets: SamplePacket[] = [];
  let index = 0;
  const add = (frame: Uint8Array, originalLength = frame.length) => {
    packets.push({ frame, epoch: BASE_EPOCH_SECONDS + index * 0.23, originalLength });
    index += 1;
  };
  const eth = (macDestination: number[], payload: Uint8Array) =>
    ethernet(macDestination, CLIENT_MAC, 0x0800, payload);
  const tcpPacket = (
    source: string,
    destination: string,
    sourcePort: number,
    destinationPort: number,
    flags: TcpFlagName[],
    payload: Uint8Array,
    sequence = 1000,
    acknowledgement = 0,
  ) => eth(SERVER_MAC, tcp(source, destination, sourcePort, destinationPort, flags, payload, sequence, acknowledgement));

  add(ethernet(SERVER_MAC, CLIENT_MAC, 0x0806, arpRequest("192.168.10.23", "10.20.30.1")));
  add(ethernet(CLIENT_MAC, SERVER_MAC, 0x0806, arpReply("10.20.30.1", "192.168.10.23")));
  add(eth(GATEWAY_MAC, udp("0.0.0.0", "255.255.255.255", 68, 67, dhcpPacket(1, 1, 0x11223344))));
  add(eth(GATEWAY_MAC, udp("192.168.10.1", "255.255.255.255", 67, 68, dhcpPacket(2, 2, 0x11223344))));

  const dnsPairs: Array<[string, string | undefined]> = [
    ["www.example-lab.test", "10.20.30.50"],
    ["api.example-lab.test", "10.20.30.60"],
    ["beacon.example-lab.test", "10.20.30.90"],
    ["beacon.example-lab.test", "10.20.30.90"],
    ["beacon.example-lab.test", "10.20.30.90"],
    ["beacon.example-lab.test", "10.20.30.90"],
    ["missing.example-lab.test", undefined],
    ...RANDOM_LABELS.map((label) => [`${label}.example-lab.test`, undefined] as [string, string | undefined]),
  ];
  dnsPairs.forEach(([domain, answer], pairIndex) => {
    const transactionId = 0x1000 + pairIndex;
    add(eth(GATEWAY_MAC, udp("192.168.10.23", "192.168.10.53", 53124 + pairIndex, 53, dnsQuery(transactionId, domain))));
    add(eth(CLIENT_MAC, udp("192.168.10.53", "192.168.10.23", 53, 53124 + pairIndex, dnsResponse(transactionId, domain, answer))));
  });
  add(eth(GATEWAY_MAC, udp("192.168.10.23", "192.168.10.1", 51200, 123, new Uint8Array(48).fill(0x41))));

  add(tcpPacket("192.168.10.23", "10.20.30.40", 52412, 443, ["syn"], new Uint8Array(0), 5000));
  add(eth(CLIENT_MAC, tcp("10.20.30.40", "192.168.10.23", 443, 52412, ["syn", "ack"], new Uint8Array(0), 7000, 5001)));
  add(tcpPacket("192.168.10.23", "10.20.30.40", 52412, 443, ["ack"], new Uint8Array(0), 5001, 7001));
  add(tcpPacket("192.168.10.23", "10.20.30.40", 52412, 443, ["psh", "ack"], tlsClientHello("secure.example-lab.test", 3), 5001, 7001));
  add(eth(CLIENT_MAC, tcp("10.20.30.40", "192.168.10.23", 443, 52412, ["psh", "ack"], tlsServerHello(7), 7001, 5100)));
  add(tcpPacket("192.168.10.23", "10.20.30.40", 52412, 443, ["psh", "ack"], tlsApplicationData(96, 11), 5100, 7300));
  add(eth(CLIENT_MAC, tcp("10.20.30.40", "192.168.10.23", 443, 52412, ["psh", "ack"], tlsApplicationData(128, 29), 7300, 5196)));

  add(tcpPacket("192.168.10.23", "10.20.30.50", 52418, 80, ["syn"], new Uint8Array(0), 8000));
  add(eth(SERVER_MAC, tcp("10.20.30.50", "192.168.10.23", 80, 52418, ["syn", "ack"], new Uint8Array(0), 9000, 8001)));
  add(tcpPacket("192.168.10.23", "10.20.30.50", 52418, 80, ["ack"], new Uint8Array(0), 8001, 9001));
  add(tcpPacket("192.168.10.23", "10.20.30.50", 52418, 80, ["psh", "ack"], httpRequest("/login"), 8001, 9001));
  add(eth(SERVER_MAC, tcp("10.20.30.50", "192.168.10.23", 80, 52418, ["psh", "ack"], httpResponse(), 9001, 8100)));
  add(tcpPacket("192.168.10.23", "10.20.30.50", 52418, 80, ["fin", "ack"], new Uint8Array(0), 8100, 9300));

  const scanPorts = [21, 22, 23, 25, 3306, 8080, 9000, 9100, 9200, 9300];
  scanPorts.forEach((port, portIndex) => {
    const frame = new ByteWriter()
      .bytes(SERVER_MAC)
      .bytes(SCANNER_MAC)
      .u16(0x0800, false)
      .bytes(tcp("192.168.10.77", "10.20.30.40", 61000 + portIndex, port, ["syn"], new Uint8Array(0), 12000 + portIndex))
      .toBytes();
    add(frame);
  });
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const frame = new ByteWriter()
      .bytes(SERVER_MAC)
      .bytes(SCANNER_MAC)
      .u16(0x0800, false)
      .bytes(tcp("192.168.10.77", "10.20.30.60", 62000, 22, ["syn"], new Uint8Array(0), 13000 + attempt))
      .toBytes();
    add(frame);
  }

  for (let host = 1; host <= 6; host += 1) {
    const frame = new ByteWriter()
      .bytes(GATEWAY_MAC)
      .bytes(SCANNER_MAC)
      .u16(0x0800, false)
      .bytes(icmpEcho("192.168.10.77", `10.20.30.${host}`, 0x2200 + host))
      .toBytes();
    add(frame);
  }
  add(eth(CLIENT_MAC, icmpReply("10.20.30.1", "192.168.10.77", 0x2201)));
  add(eth(CLIENT_MAC, icmpReply("10.20.30.2", "192.168.10.77", 0x2202)));

  add(tcpPacket("192.168.10.23", "203.0.113.77", 53000, 9443, ["syn"], new Uint8Array(0), 20000));
  add(eth(CLIENT_MAC, tcp("203.0.113.77", "192.168.10.23", 9443, 53000, ["syn", "ack"], new Uint8Array(0), 21000, 20001)));
  add(tcpPacket("192.168.10.23", "203.0.113.77", 53000, 9443, ["ack"], new Uint8Array(0), 20001, 21001));
  for (let chunk = 0; chunk < 16; chunk += 1) {
    add(
      tcpPacket(
        "192.168.10.23",
        "203.0.113.77",
        53000,
        9443,
        ["psh", "ack"],
        tlsApplicationData(1100, chunk * 13),
        20001 + chunk * 1100,
        21001,
      ),
    );
  }

  return packets;
}

function writeClassicPcap(packets: SamplePacket[]): Uint8Array {
  const writer = new ByteWriter()
    .u32(0xa1b2c3d4, false)
    .u16(2, false)
    .u16(4, false)
    .u32(0, false)
    .u32(0, false)
    .u32(65535, false)
    .u32(1, false);
  for (const packet of packets) {
    const seconds = Math.floor(packet.epoch);
    const microseconds = Math.round((packet.epoch - seconds) * 1e6);
    writer
      .u32(seconds, false)
      .u32(microseconds, false)
      .u32(packet.frame.length, false)
      .u32(packet.originalLength, false)
      .bytes(packet.frame);
  }
  return writer.toBytes();
}

function paddedLength(length: number): number {
  return length + ((4 - (length % 4)) % 4);
}

function writePcapNg(packets: SamplePacket[]): Uint8Array {
  const writer = new ByteWriter();
  const sectionBody = new ByteWriter()
    .bytes([0x4d, 0x3c, 0x2b, 0x1a])
    .u16(1)
    .u16(0)
    .u64LowHigh(0xffffffff, 0xffffffff)
    .toBytes();
  const sectionLength = 12 + sectionBody.length;
  writer
    .u32(0x0a0d0d0a)
    .u32(sectionLength)
    .bytes(sectionBody)
    .u32(sectionLength);

  const interfaceBody = new ByteWriter().u16(1).u16(0).u32(65535).toBytes();
  const interfaceLength = 12 + interfaceBody.length;
  writer.u32(1).u32(interfaceLength).bytes(interfaceBody).u32(interfaceLength);

  packets.forEach((packet, packetIndex) => {
    if (packetIndex === 8) {
      // One Simple Packet Block exercises the timestamp-less supported block type.
      const padded = paddedLength(packet.frame.length);
      const blockLength = 16 + padded;
      writer
        .u32(3)
        .u32(blockLength)
        .u32(packet.originalLength)
        .bytes(packet.frame)
        .zeros(padded - packet.frame.length)
        .u32(blockLength);
      return;
    }
    const ticks = Math.round(packet.epoch * 1e6);
    const high = Math.floor(ticks / 4294967296);
    const low = ticks % 4294967296;
    const padded = paddedLength(packet.frame.length);
    const blockLength = 32 + padded;
    writer
      .u32(6)
      .u32(blockLength)
      .u32(0)
      .u32(high)
      .u32(low)
      .u32(packet.frame.length)
      .u32(packet.originalLength)
      .bytes(packet.frame)
      .zeros(padded - packet.frame.length)
      .u32(blockLength);
  });

  return writer.toBytes();
}

let cachedPackets: SamplePacket[] | null = null;

function samplePackets(): SamplePacket[] {
  if (!cachedPackets) cachedPackets = buildSamplePackets();
  return cachedPackets;
}

export function buildSamplePcap(): Uint8Array {
  return writeClassicPcap(samplePackets());
}

export function buildSamplePcapNg(): Uint8Array {
  return writePcapNg(samplePackets());
}

export function buildSampleCapture(format: CaptureFormat): Uint8Array {
  return format === "pcapng" ? buildSamplePcapNg() : buildSamplePcap();
}

export function sampleFilename(format: CaptureFormat): string {
  return format === "pcapng" ? SAMPLE_PCAPNG_FILENAME : SAMPLE_PCAP_FILENAME;
}
