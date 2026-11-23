import { ChatOllama } from '@langchain/ollama';
import type { AssistantController, AssistantHost } from './contract';
import { createAssistantController, type CreateAssistantOptions } from './core/controller';

export * from './contract';
export { createMockAssistant } from './mock/createMockAssistant';
export { roleFromRoleId } from './core/repair';

/**
 * Entry point of the module (detailed-spec 3.1). Importing has no side effects;
 * work starts here and ends with `dispose()`. Load lazily with `import()`.
 */
export function createAssistant(host: AssistantHost, options: Partial<CreateAssistantOptions> = {}): AssistantController {
  return createAssistantController(host, {
    // No bindTools: the Gateway adds the tools of its contract; ChatOllama still parses the tool calls it returns.
    createModel: ({ fetch }) => new ChatOllama({
      // The Gateway overrides the model name; this value is only a placeholder.
      model: 'gateway',
      baseUrl: `${host.endpoints.assistant.replace(/\/+$/, '')}/api/assistant/v1`,
      fetch,
      checkOrPullModel: false,
    }),
    ...options,
  });
}
