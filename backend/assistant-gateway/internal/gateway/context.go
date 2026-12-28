package gateway

// lastTurns keeps at most max of the newest messages, starting at a user message so a turn is never split; the newest
// turn is kept whole even when it alone has more messages.
func lastTurns(messages []clientMessage, max int) []clientMessage {
	if len(messages) <= max {
		return messages
	}
	newest := 0
	for i, message := range messages {
		if message.Role != "user" {
			continue
		}
		newest = i
		if i >= len(messages)-max {
			return messages[i:]
		}
	}
	return messages[newest:]
}

// fitContext drops the oldest turns until the estimated prompt (system prompt, tool definitions, messages) fits budget
// tokens (ADR-014). A turn starts at a user message and runs until the next one, so a tool call always stays with its
// result. The newest turn is always kept, even when it alone does not fit. Returns the messages to send and how many
// were dropped.
func fitContext(system string, tools []OllamaTool, messages []clientMessage, budget int) ([]clientMessage, int) {
	fixed := EstimateTokens(system)
	if len(tools) > 0 {
		fixed += EstimateTokens(string(Marshal(tools)))
	}
	// suffix[i] is the estimated size of messages[i:].
	suffix := make([]int, len(messages)+1)
	for i := len(messages) - 1; i >= 0; i-- {
		suffix[i] = suffix[i+1] + EstimateTokens(string(Marshal(messages[i])))
	}
	if fixed+suffix[0] <= budget {
		return messages, 0
	}
	last := 0
	for i, message := range messages {
		if message.Role != "user" || i == 0 {
			continue
		}
		last = i
		if fixed+suffix[i] <= budget {
			return messages[i:], i
		}
	}
	return messages[last:], last
}
