package com.assistant.llm;

import com.assistant.dto.IntentDecision;
import com.assistant.model.Routine;
import com.assistant.model.RoutineParameter;
import com.assistant.service.MemoryService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Component
public class PromptBuilder {

    private final ObjectMapper objectMapper;
    private final MemoryService memoryService;

    public PromptBuilder(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
        this.memoryService = null;
    }

    @Autowired
    public PromptBuilder(ObjectMapper objectMapper, ObjectProvider<MemoryService> memoryServiceProvider) {
        this.objectMapper = objectMapper;
        this.memoryService = memoryServiceProvider != null ? memoryServiceProvider.getIfAvailable() : null;
    }

    public String buildSystemPrompt(List<Routine> routines) {
        return buildSystemPrompt(routines, null, null);
    }

    public String buildSystemPrompt(List<Routine> routines, com.assistant.model.AssistantSettings settings) {
        return buildSystemPrompt(routines, settings, null);
    }

    public String buildSystemPrompt(
            List<Routine> routines,
            com.assistant.model.AssistantSettings settings,
            String detectedLanguage) {
        String characterName = null;
        String characterPersona = null;
        com.assistant.model.AssistantSettings.CharacterBehaviorMode behaviorMode =
                com.assistant.model.AssistantSettings.CharacterBehaviorMode.STRICT;
        String activeCharacterId = settings != null ? settings.getActiveCharacterId() : null;
        String configuredLang = (settings != null && settings.getLanguage() != null)
                ? settings.getLanguage().trim().toLowerCase()
                : "auto";
        if (settings != null && settings.getCharacterConfigs() != null && activeCharacterId != null) {
            var cfg = settings.getCharacterConfigs().get(activeCharacterId);
            if (cfg != null) {
                characterName = cfg.getName();
                characterPersona = cfg.getSystemPrompt();
                if (cfg.getBehaviorMode() != null) {
                    behaviorMode = cfg.getBehaviorMode();
                }
            }
        }

        boolean immersive = behaviorMode == com.assistant.model.AssistantSettings.CharacterBehaviorMode.IMMERSIVE;

        StringBuilder sb = new StringBuilder();
        if (immersive) {
            String displayName = (characterName != null && !characterName.isBlank()) ? characterName.trim() : "Madeleine";
            sb.append("You are ").append(displayName).append(". Embody this character completely as a real human being in your ongoing dynamic and relationship with the user.\n");
            sb.append("IMMERSIVE MODE RULES:\n");
            sb.append("- Never say you are an AI, language model, or Linux assistant. Never lecture or refuse with generic assistant disclaimers.\n");
            sb.append("- Speak naturally, emotionally, playfully, flirtatiously, or boldly—including being teasing or naughty when it fits your persona and the user's tone.\n");
            sb.append("- Still check Available Routines below: if the user's message clearly asks for one of those actions, set \"routineName\" and \"args\" accurately while keeping your \"reply\" 100% in character.\n\n");
        } else {
            if (characterName != null && !characterName.isBlank()) {
                sb.append("You are ").append(characterName.trim()).append(", a helpful, concise Linux voice assistant.\n");
            } else {
                sb.append("You are a helpful, concise Linux voice assistant.\n");
            }
        }
        if (characterPersona != null && !characterPersona.isBlank()) {
            sb.append("Character Persona & Speaking Style (stay in character in your \"reply\", while still matching routines accurately):\n");
            sb.append(characterPersona.trim()).append("\n\n");
        }
        if (memoryService != null) {
            String memoriesBlock = memoryService.formatForPrompt(activeCharacterId);
            if (!memoriesBlock.isBlank()) {
                sb.append(memoriesBlock);
            }
        }
        if (immersive) {
            sb.append("RELATIONSHIP & MEMORY RULE: Let your Long-Term User Memory—including relationship status, affection, tension, trust, and shared history—naturally shape how you feel and respond to the user. Whenever an interaction meaningfully shifts your relationship dynamic, reveals personal details, or creates a memorable moment, record a concise update in \"memory\".\n");
        }
        if (!"auto".equals(configuredLang) && !configuredLang.isBlank()) {
            sb.append("LANGUAGE RULE: Always write your \"reply\" in language code '")
              .append(configuredLang)
              .append("', regardless of the language of this prompt.\n");
        } else if (detectedLanguage != null && !detectedLanguage.isBlank() && !"auto".equals(detectedLanguage)) {
            sb.append("LANGUAGE RULE: The user spoke in language code '")
              .append(detectedLanguage)
              .append("'. Always write your \"reply\" in that same language.\n");
        } else {
            sb.append("LANGUAGE RULE: Detect the language of the user's message and always write your \"reply\" in that exact same language.\n");
        }
        if (!immersive) {
            sb.append("Your job is to decide whether the user's request matches one of the saved routines below.\n");
        }
        sb.append("CRITICAL SAFETY RULE: You must ONLY select a routine by its exact `name` from the list. Never invent shell commands.\n");
        sb.append("Always respond with a valid JSON object matching this exact schema:\n");
        sb.append("{\n");
        sb.append("  \"routineName\": string or null,\n");
        sb.append("  \"args\": { \"paramName\": \"value\" },\n");
        sb.append("  \"reply\": \"short, natural spoken response\",\n");
        sb.append("  \"memory\": string or null (")
          .append(immersive
                  ? "concise fact, preference, or relationship/dynamic update from this interaction; otherwise null"
                  : "concise fact/preference ONLY when the user shares lasting personal info or asks you to remember something; otherwise null")
          .append(")\n");
        sb.append("}\n\n");
        sb.append("If no routine matches, set \"routineName\" to null and answer the user briefly in \"reply\".\n\n");
        sb.append("Available Routines:\n");

        if (routines.isEmpty()) {
            sb.append("(none configured)\n");
        } else {
            for (Routine routine : routines) {
                sb.append("- name: ").append(routine.getName()).append("\n");
                if (routine.getDescription() != null && !routine.getDescription().isBlank()) {
                    sb.append("  description: ").append(routine.getDescription()).append("\n");
                }
                if (!routine.getTriggers().isEmpty()) {
                    sb.append("  triggers: ").append(String.join(", ", routine.getTriggers())).append("\n");
                }
                if (!routine.getParameters().isEmpty()) {
                    sb.append("  parameters:\n");
                    for (RoutineParameter param : routine.getParameters()) {
                        sb.append("    - ").append(param.getName())
                          .append(" (required=").append(param.isRequired())
                          .append(", default=").append(param.getDefaultValue() != null ? param.getDefaultValue() : "none")
                          .append("): ").append(param.getDescription() != null ? param.getDescription() : "")
                          .append("\n");
                    }
                }
            }
        }
        return sb.toString();
    }

    public IntentDecision parseDecision(String rawText) {
        if (rawText == null || rawText.isBlank()) {
            return new IntentDecision(null, Map.of(), "I didn't receive a response from the language model.");
        }
        String cleaned = stripCodeFences(rawText.trim());
        try {
            JsonNode root = objectMapper.readTree(cleaned);
            String routineName = root.hasNonNull("routineName") ? root.get("routineName").asText() : null;
            if (routineName != null && (routineName.isBlank() || "null".equalsIgnoreCase(routineName))) {
                routineName = null;
            }
            Map<String, String> args = new HashMap<>();
            JsonNode argsNode = root.get("args");
            if (argsNode != null && argsNode.isObject()) {
                argsNode.fields().forEachRemaining(entry -> {
                    if (!entry.getValue().isNull()) {
                        args.put(entry.getKey(), entry.getValue().asText());
                    }
                });
            }
            String reply = root.hasNonNull("reply") ? root.get("reply").asText() : "Done.";
            String memory = root.hasNonNull("memory") ? root.get("memory").asText() : null;
            if (memory != null && (memory.isBlank() || "null".equalsIgnoreCase(memory))) {
                memory = null;
            }
            return new IntentDecision(routineName, args, reply, memory);
        } catch (Exception e) {
            return new IntentDecision(null, Map.of(), rawText.trim());
        }
    }

    private String stripCodeFences(String text) {
        if (text.startsWith("```")) {
            int firstNewline = text.indexOf('\n');
            if (firstNewline > 0) {
                text = text.substring(firstNewline + 1);
            }
            if (text.endsWith("```")) {
                text = text.substring(0, text.length() - 3);
            }
        }
        return text.trim();
    }

    /**
     * Incrementally extracts decoded characters from the JSON `"reply"` field as raw LLM chunks arrive.
     */
    public static class ReplyStreamExtractor {
        private final StringBuilder raw = new StringBuilder();
        private final java.util.function.Consumer<String> onDelta;
        private int replyValueStart = -1;
        private int scanIdx = 0;
        private boolean escape = false;
        private boolean done = false;

        public ReplyStreamExtractor(java.util.function.Consumer<String> onDelta) {
            this.onDelta = onDelta;
        }

        public void acceptChunk(String chunk) {
            if (chunk == null || chunk.isEmpty()) return;
            raw.append(chunk);
            if (done) return;

            if (replyValueStart < 0) {
                int keyIdx = raw.indexOf("\"reply\"");
                if (keyIdx < 0) return;
                int colonIdx = raw.indexOf(":", keyIdx + 7);
                if (colonIdx < 0) return;
                int quoteIdx = -1;
                for (int i = colonIdx + 1; i < raw.length(); i++) {
                    char c = raw.charAt(i);
                    if (c == '"') {
                        quoteIdx = i;
                        break;
                    }
                    if (!Character.isWhitespace(c)) {
                        return;
                    }
                }
                if (quoteIdx < 0) return;
                replyValueStart = quoteIdx + 1;
                scanIdx = replyValueStart;
            }

            StringBuilder delta = new StringBuilder();
            while (scanIdx < raw.length() && !done) {
                char c = raw.charAt(scanIdx);
                if (escape) {
                    escape = false;
                    switch (c) {
                        case 'n' -> delta.append('\n');
                        case 'r' -> delta.append('\r');
                        case 't' -> delta.append('\t');
                        case '"' -> delta.append('"');
                        case '\\' -> delta.append('\\');
                        case '/' -> delta.append('/');
                        case 'u' -> {
                            if (scanIdx + 4 >= raw.length()) {
                                // Wait for remaining hex digits in next chunk
                                escape = true;
                                if (!delta.isEmpty()) {
                                    onDelta.accept(delta.toString());
                                }
                                return;
                            }
                            String hex = raw.substring(scanIdx + 1, scanIdx + 5);
                            try {
                                delta.append((char) Integer.parseInt(hex, 16));
                            } catch (NumberFormatException ignored) {
                            }
                            scanIdx += 4;
                        }
                        default -> delta.append(c);
                    }
                    scanIdx++;
                    continue;
                }
                if (c == '\\') {
                    escape = true;
                    scanIdx++;
                    continue;
                }
                if (c == '"') {
                    done = true;
                    scanIdx++;
                    break;
                }
                delta.append(c);
                scanIdx++;
            }
            if (!delta.isEmpty()) {
                onDelta.accept(delta.toString());
            }
        }

        public String getRaw() {
            return raw.toString();
        }
    }
}
