// Deterministic, in-process model for the PTY smoke test. Never contacts a provider.
import { createAssistantMessageEventStream, type AssistantMessage } from "@earendil-works/pi-ai";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { layoutFixture } from "./fixtures.ts";

export default function (pi: ExtensionAPI) {
  pi.registerProvider("artifact-smoke", {
    baseUrl: "http://127.0.0.1",
    apiKey: "fixture",
    api: "artifact-smoke",
    models: [{ id: "fixture-model", name: "Fixture", reasoning: false, input: ["text"],
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, contextWindow: 8192, maxTokens: 1024 }],
    streamSimple(model, context) {
      const stream = createAssistantMessageEventStream();
      const followUp = context.messages.some((message) => message.role === "toolResult");
      const message: AssistantMessage = {
        role: "assistant", provider: model.provider, model: model.id, api: model.api,
        content: [], timestamp: Date.now(), stopReason: followUp ? "stop" : "toolUse",
        usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0,
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
      };
      stream.push({ type: "start", partial: message });
      if (followUp) {
        const text = "Final reply from the offline fixture.";
        message.content.push({ type: "text", text });
        stream.push({ type: "text_end", contentIndex: 0, content: text, partial: message });
      } else {
        const spec = JSON.stringify(layoutFixture);
        const toolCall = { type: "toolCall" as const, id: "fixture-call", name: "show_artifact", arguments: { spec, open: true } };
        message.content.push(toolCall);
        stream.push({ type: "toolcall_end", contentIndex: 0, toolCall, partial: message });
      }
      stream.push({ type: "done", reason: message.stopReason, message });
      stream.end();
      return stream;
    },
  });
}
