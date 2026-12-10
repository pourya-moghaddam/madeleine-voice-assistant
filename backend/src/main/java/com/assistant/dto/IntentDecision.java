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

    public IntentDecision(String routineName, Map<String, String> args, String reply) {
        this.routineName = routineName;
        this.args = args != null ? args : new HashMap<>();
        this.reply = reply;
    }

    public void setArgs(Map<String, String> args) {
        this.args = args != null ? args : new HashMap<>();
    }
}
