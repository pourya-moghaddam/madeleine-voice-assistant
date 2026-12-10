package com.assistant.llm;

import com.assistant.dto.IntentDecision;
import com.assistant.model.AssistantSettings;
import com.assistant.model.Routine;

import java.util.List;
import java.util.function.Consumer;

public interface LlmProvider {
    AssistantSettings.LlmProviderType getType();

    default IntentDecision decide(String userMessage, List<Routine> routines, AssistantSettings settings) {
        return decide(userMessage, routines, settings, null);
    }

    IntentDecision decide(String userMessage, List<Routine> routines, AssistantSettings settings, String detectedLanguage);

    default IntentDecision streamDecide(
            String userMessage,
            List<Routine> routines,
            AssistantSettings settings,
            Consumer<String> onReplyDelta) {
        return streamDecide(userMessage, routines, settings, null, onReplyDelta);
    }

    default IntentDecision streamDecide(
            String userMessage,
            List<Routine> routines,
            AssistantSettings settings,
            String detectedLanguage,
            Consumer<String> onReplyDelta) {
        IntentDecision decision = decide(userMessage, routines, settings, detectedLanguage);
        if (decision.getReply() != null && !decision.getReply().isEmpty()) {
            onReplyDelta.accept(decision.getReply());
        }
        return decision;
    }
}
