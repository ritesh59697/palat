import { test } from "node:test";
import assert from "node:assert/strict";
import { clientIp } from "../server/client-ip.ts";

const req = (headers: Record<string, string>, remote = "10.0.0.9") => ({ headers, socket: { remoteAddress: remote } }) as never;
// Render edge as observed by a public header probe: XFF = <whatever client sent>, <client>, <cloudflare>, <render>
const render = { trustProxy: true, proxyHops: 3, clientIpHeader: "true-client-ip" };

test("true-client-ip wins when present and valid", () => {
  assert.equal(clientIp(req({ "true-client-ip": "203.0.113.7", "x-forwarded-for": "1.1.1.1, 203.0.113.7, 172.71.0.1, 10.1.1.1" }), render), "203.0.113.7");
});
test("hop count counts from the right, so a spoofed left entry changes nothing", () => {
  const cfg = { ...render, clientIpHeader: "" };
  const real = "203.0.113.7, 172.71.0.1, 10.1.1.1";
  assert.equal(clientIp(req({ "x-forwarded-for": real }), cfg), "203.0.113.7");
  assert.equal(clientIp(req({ "x-forwarded-for": "6.6.6.6, " + real }), cfg), "203.0.113.7");
  assert.equal(clientIp(req({ "x-forwarded-for": "9.9.9.9, 6.6.6.6, " + real }), cfg), "203.0.113.7");
});
test("rotating proxy addresses never become the client", () => {
  const cfg = { ...render, clientIpHeader: "" };
  const a = clientIp(req({ "x-forwarded-for": "203.0.113.7, 172.71.0.1, 10.1.1.1" }), cfg);
  const b = clientIp(req({ "x-forwarded-for": "203.0.113.7, 172.71.9.9, 10.1.2.2" }), cfg);
  assert.equal(a, b);
});
test("invalid header value falls back to the chain, then to the socket", () => {
  assert.equal(clientIp(req({ "true-client-ip": "not-an-ip", "x-forwarded-for": "203.0.113.7, 172.71.0.1, 10.1.1.1" }), render), "203.0.113.7");
  assert.equal(clientIp(req({ "true-client-ip": "garbage" }), render), "10.0.0.9");
});
test("untrusted proxy mode ignores headers entirely", () => {
  assert.equal(clientIp(req({ "true-client-ip": "203.0.113.7" }), { trustProxy: false, proxyHops: 0, clientIpHeader: "" }), "10.0.0.9");
});
test("ipv6 client is accepted", () => {
  assert.equal(clientIp(req({ "true-client-ip": "2001:db8::1" }), render), "2001:db8::1");
});
