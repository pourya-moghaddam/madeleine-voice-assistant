package com.assistant.service;

import com.assistant.model.UserMemory;
import com.assistant.repository.UserMemoryRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.List;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class MemoryService {

    private static final int MAX_PROMPT_MEMORIES = 25;
    private static final int MAX_CONTENT_LEN = 500;

    private final UserMemoryRepository repository;

    public List<UserMemory> listMemories() {
        return repository.findAllByOrderByUpdatedAtDesc();
    }

    public UserMemory saveMemory(String content, String category, String characterId) {
        if (content == null || content.isBlank()) {
            throw new IllegalArgumentException("Memory content cannot be empty");
        }
        String trimmed = content.trim();
        if (trimmed.length() > MAX_CONTENT_LEN) {
            trimmed = trimmed.substring(0, MAX_CONTENT_LEN);
        }
        String normalizedCategory = (category != null && !category.isBlank())
                ? category.trim().toLowerCase()
                : "fact";

        UserMemory memory = repository.findFirstByContentIgnoreCase(trimmed)
                .orElseGet(UserMemory::new);
        memory.setContent(trimmed);
        memory.setCategory(normalizedCategory);
        memory.setCharacterId(characterId != null && !characterId.isBlank() ? characterId.trim() : null);
        if (memory.getCreatedAt() == null) {
            memory.setCreatedAt(Instant.now());
        }
        memory.setUpdatedAt(Instant.now());
        return repository.save(memory);
    }

    public void deleteMemory(String id) {
        repository.deleteById(id);
    }

    public void clearAll() {
        repository.deleteAll();
    }

    public String formatForPrompt(String activeCharacterId) {
        List<UserMemory> all = listMemories();
        List<UserMemory> relevant = all.stream()
                .filter(m -> m.getCharacterId() == null || m.getCharacterId().isBlank()
                        || (activeCharacterId != null && m.getCharacterId().equalsIgnoreCase(activeCharacterId)))
                .limit(MAX_PROMPT_MEMORIES)
                .toList();
        if (relevant.isEmpty()) {
            return "";
        }
        return relevant.stream()
                .map(m -> "- [" + (m.getCategory() != null ? m.getCategory() : "fact") + "] " + m.getContent())
                .collect(Collectors.joining("\n", "Long-Term User Memory (facts & preferences to remember):\n", "\n\n"));
    }
}
