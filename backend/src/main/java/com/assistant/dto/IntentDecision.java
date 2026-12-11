package com.assistant.dto;

import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.HashMap;
import java.util.Map;

/**
 * Structured decision returned by the LLM (Gemini or Ollama).
 */
@Data
@NoArgsConstructor
public class IntentDecision {
    private String routineName;
    private Map<String, String> args = new HashMap<>();
    private String reply;
    private String memory;

    public IntentDecision(String routineName, Map<String, String> args, String reply) {
        this(routineName, args, reply, null);
    }

    public IntentDecision(String routineName, Map<String, String> args, String reply, String memory) {
        this.routineName = routineName;
        this.args = args != null ? args : new HashMap<>();
        this.reply = reply;
        this.memory = memory;
    }

    public void setArgs(Map<String, String> args) {
        this.args = args != null ? args : new HashMap<>();
    }
}
