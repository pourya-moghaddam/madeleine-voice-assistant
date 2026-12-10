package com.assistant.controller;

import com.assistant.model.ChatSession;
import com.assistant.repository.ChatSessionRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/sessions")
@RequiredArgsConstructor
public class ChatSessionController {

    private final ChatSessionRepository sessionRepository;

    @GetMapping
    public List<ChatSession> listSessions() {
        return sessionRepository.findAllByOrderByUpdatedAtDesc();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public ChatSession createSession(@RequestBody(required = false) Map<String, String> body) {
        ChatSession session = new ChatSession();
        if (body != null && body.get("title") != null && !body.get("title").isBlank()) {
            session.setTitle(body.get("title").trim());
        }
        return sessionRepository.save(session);
    }

    @GetMapping("/{id}")
    public ChatSession getSession(@PathVariable String id) {
        return sessionRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Session not found"));
    }

    @PatchMapping("/{id}")
    public ChatSession renameSession(@PathVariable String id, @RequestBody Map<String, String> body) {
        ChatSession session = sessionRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Session not found"));
        String title = body.get("title");
        if (title != null && !title.isBlank()) {
            session.setTitle(title.trim());
            session.setUpdatedAt(Instant.now());
            sessionRepository.save(session);
        }
        return session;
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteSession(@PathVariable String id) {
        if (!sessionRepository.existsById(id)) {
            return ResponseEntity.notFound().build();
        }
        sessionRepository.deleteById(id);
        return ResponseEntity.noContent().build();
    }
}
