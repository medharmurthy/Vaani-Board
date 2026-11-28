import type { AgentModel, AgentModelRequest, AgentToolCallPart } from '@cline/shared';
import OpenAI from 'openai';
import type { ResponseInput, ResponseOutputItem, Tool } from 'openai/resources/responses/responses';
import { toResponseInputItems } from 'openai/lib/responses/ResponseInputItems';
import { CHATGPT_API, ChatGptError, getChatGptAccess, recordChatGptSuccess } from './account';

const namespace = 'classroom';
const json = (value: unknown) => JSON.stringify(value ?? null);

function modelInput(messages: AgentModelRequest['messages'], priorTurns: Map<string, ResponseOutputItem[]>): ResponseInput {
  const input: ResponseInput = [];
  const replayed = new Set<ResponseOutputItem[]>();
  for (const message of messages) {
    const call = message.content.find((item): item is AgentToolCallPart => item.type === 'tool-call' && priorTurns.has(item.toolCallId));
    const originalOutput = call && priorTurns.get(call.toolCallId);
    if (originalOutput) {
      if (!replayed.has(originalOutput)) input.push(...toResponseInputItems(originalOutput));
      replayed.add(originalOutput);
      continue;
    }
    for (const item of message.content) {
      if (item.type === 'text' && message.role !== 'tool') {
        input.push({ role: message.role, content: item.text });
      } else if (item.type === 'tool-call') {
        input.push({ type: 'function_call', name: item.toolName, namespace, call_id: item.toolCallId, arguments: json(item.input) });
      } else if (item.type === 'tool-result') {
        input.push({ type: 'function_call_output', call_id: item.toolCallId, output: json(item.output) });
      }
    }
  }
  return input;
}

export async function chatGptModel(requestSignal?: AbortSignal) {
  const access = await getChatGptAccess(requestSignal);
  const client = new OpenAI({
    apiKey: access.token,
    baseURL: CHATGPT_API,
    organization: null,
    project: null,
    defaultHeaders: {
      authorization: `Bearer ${access.token}`,
      'openai-organization': null,
      'openai-project': null,
    },
    logLevel: 'off',
    maxRetries: 0,
    fetchOptions: { redirect: 'error' },
  });
  let failure: ChatGptError | undefined;
  const priorTurns = new Map<string, ResponseOutputItem[]>();
  const model: AgentModel = {
    async *stream(request) {
      const signals = [access.signal, AbortSignal.timeout(65_000)];
      if (request.signal) signals.push(request.signal);
      const signal = AbortSignal.any(signals);
      const tools: Tool[] = request.tools.length ? [{
        type: 'namespace',
        name: namespace,
        description: 'Validated teaching and classroom board tools.',
        tools: request.tools.map(tool => ({
          type: 'function', name: tool.name, description: tool.description, parameters: tool.inputSchema, strict: false,
        })),
      }] : [];
      try {
        const stream = await client.responses.create({
          model: access.model,
          instructions: request.systemPrompt,
          input: modelInput(request.messages, priorTurns),
          tools,
          store: false,
          stream: true,
        }, { signal });
        for await (const event of stream) {
          if (event.type === 'response.output_text.delta') {
            yield { type: 'text-delta', text: event.delta };
          } else if (event.type === 'response.completed') {
            const output = event.response.output;
            const calls = output.filter(item => item.type === 'function_call');
            for (const call of calls) {
              if ((call.namespace && call.namespace !== namespace) || !request.tools.some(tool => tool.name === call.name)) {
                throw new ChatGptError('unknown_tool', 'ChatGPT requested an unavailable classroom tool.', 502);
              }
              priorTurns.set(call.call_id, output);
              yield { type: 'tool-call-delta', toolCallId: call.call_id, toolName: call.name, input: JSON.parse(call.arguments) };
            }
            const usage = event.response.usage;
            if (usage) yield { type: 'usage', usage: { inputTokens: usage.input_tokens, outputTokens: usage.output_tokens } };
            yield { type: 'finish', reason: calls.length ? 'tool-calls' : 'stop' };
            return;
          } else if (event.type === 'response.incomplete' || event.type === 'response.failed' || event.type === 'error') {
            throw new ChatGptError('incomplete_response', 'ChatGPT could not finish this board request. Try a shorter command.', 502);
          }
        }
        signal.throwIfAborted();
        throw new ChatGptError('stream_interrupted', 'The ChatGPT connection closed before the request completed.', 502);
      } catch (error) {
        // Keep raw SDK diagnostics, submitted context, and bearer credentials out of the agent and API errors.
        if (error instanceof ChatGptError) failure = error;
        else if (signal.aborted) failure = new ChatGptError('request_timeout', 'The ChatGPT request was cancelled or timed out.', 504);
        else if (error instanceof OpenAI.APIError && error.status === 429) failure = new ChatGptError('rate_limited', 'Your ChatGPT plan reached a usage limit. Check ChatGPT Settings, then retry.', 429);
        else if (error instanceof OpenAI.APIError && [401, 403].includes(error.status ?? 0)) failure = new ChatGptError('plan_unavailable', 'ChatGPT plan access was rejected. Verify the plan permission or sign in again.', 403);
        else failure = new ChatGptError('provider_error', 'ChatGPT could not complete this request. Local tools are still available.', 502);
        throw failure;
      }
    },
  };
  return {
    model,
    modelId: access.model,
    signal: access.signal,
    markVerified: () => recordChatGptSuccess(access.signal),
    reportedError: () => failure,
  };
}
