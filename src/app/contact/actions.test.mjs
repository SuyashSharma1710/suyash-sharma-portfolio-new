import { describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith(".") && !specifier.endsWith(".ts")) {
      const candidate = new URL(specifier + ".ts", context.parentURL);
      if (existsSync(fileURLToPath(candidate))) {
        return { shortCircuit: true, url: candidate.href };
      }
    }
    return nextResolve(specifier, context);
  },
});

const { submitContactForm } = await import("./actions.ts");

function buildFormData(fields) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    fd.set(k, v);
  }
  return fd;
}

describe("submitContactForm", () => {
  it("silently accepts honeypot submissions without calling fetch", async () => {
    const fetchMock = mock.method(globalThis, "fetch");
    const res = await submitContactForm(
      {},
      buildFormData({ _hp: "bot-value", name: "X", email: "bad", message: "short" })
    );
    assert.equal(res.success, true);
    assert.equal(fetchMock.mock.callCount(), 0);
    fetchMock.mock.restore();
  });

  it("returns field errors for invalid name, email, and short message", async () => {
    const res = await submitContactForm(
      {},
      buildFormData({ name: "A", email: "not-an-email", message: "too short" })
    );
    assert.equal(res.success, false);
    assert.ok(res.errors?.name?.length);
    assert.ok(res.errors?.email?.length);
    assert.ok(res.errors?.message?.length);
  });

  it("returns failure when RESEND_API_KEY is not configured", async () => {
    const prev = process.env.RESEND_API_KEY;
    delete process.env.RESEND_API_KEY;
    try {
      const res = await submitContactForm(
        {},
        buildFormData({
          name: "Maya Chen",
          email: "maya@example.com",
          scope: "Engineering Engagement",
          message: "Looking to discuss a full-stack architecture project.",
        })
      );
      assert.equal(res.success, false);
      assert.match(res.message ?? "", /temporarily unavailable/i);
    } finally {
      if (prev !== undefined) process.env.RESEND_API_KEY = prev;
    }
  });

  it("dispatches email via Resend when RESEND_API_KEY is set", async () => {
    const prev = process.env.RESEND_API_KEY;
    process.env.RESEND_API_KEY = "re_test_key";
    const fetchMock = mock.method(globalThis, "fetch", async () => {
      return new Response(JSON.stringify({ id: "email_123" }), { status: 200 });
    });
    try {
      const res = await submitContactForm(
        {},
        buildFormData({
          name: "Maya Chen",
          email: "maya@example.com",
          scope: "Engineering Engagement",
          message: "Looking to discuss a full-stack architecture project.",
        })
      );
      assert.equal(res.success, true);
      assert.equal(fetchMock.mock.callCount(), 1);
    } finally {
      fetchMock.mock.restore();
      if (prev !== undefined) {
        process.env.RESEND_API_KEY = prev;
      } else {
        delete process.env.RESEND_API_KEY;
      }
    }
  });
});
