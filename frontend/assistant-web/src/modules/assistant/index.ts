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
    createModel: ({ tools, fetch }) => {
      const model = new ChatOllama({
        // The Gateway overrides the model name; this value is only a placeholder.
        model: 'gateway',
        baseUrl: `${host.endpoints.assistant.replace(/\/+$/, '')}/api/assistant/v1`,
        fetch,
        checkOrPullModel: false,
      });
      return tools.length ? model.bindTools(tools) : model;
    },
    ...options,
  });
}
