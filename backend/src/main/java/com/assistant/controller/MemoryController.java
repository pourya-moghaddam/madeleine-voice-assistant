package com.assistant.controller;

import com.assistant.model.UserMemory;
import com.assistant.service.MemoryService;
import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/memories")
@RequiredArgsConstructor
public class MemoryController {

    private final MemoryService memoryService;

    @GetMapping
    public List<UserMemory> list() {
        return memoryService.listMemories();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public UserMemory create(@RequestBody CreateMemoryRequest req) {
        return memoryService.saveMemory(req.getContent(), req.getCategory(), req.getCharacterId());
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable String id) {
        memoryService.deleteMemory(id);
    }

    @DeleteMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void clearAll() {
        memoryService.clearAll();
    }

    @Data
    public static class CreateMemoryRequest {
        private String content;
        private String category;
        private String characterId;
    }
}
