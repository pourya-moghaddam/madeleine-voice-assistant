package com.assistant.llm;

import com.assistant.dto.IntentDecision;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

class PromptBuilderTest {

    private final PromptBuilder promptBuilder = new PromptBuilder(new ObjectMapper());

    @Test
    void parsesFencedJsonIntentDecision() {
        String raw = """
                ```json
                {
                  "routineName": "restart_service",
                  "args": { "service_name": "docker" },
                  "reply": "Restarting docker now."
                }
                ```
                """;

        IntentDecision decision = promptBuilder.parseDecision(raw);
        assertEquals("restart_service", decision.getRoutineName());
        assertEquals("docker", decision.getArgs().get("service_name"));
        assertEquals("Restarting docker now.", decision.getReply());
    }

    @Test
    void treatsNullStringRoutineNameAsConversational() {
        String raw = """
                {
                  "routineName": "null",
                  "args": {},
                  "reply": "Hello there!"
                }
                """;

        IntentDecision decision = promptBuilder.parseDecision(raw);
        assertNull(decision.getRoutineName());
        assertEquals("Hello there!", decision.getReply());
    }
}
