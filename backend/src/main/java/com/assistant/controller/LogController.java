package com.assistant.controller;

import com.assistant.model.ExecutionLog;
import com.assistant.repository.ExecutionLogRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/logs")
@RequiredArgsConstructor
public class LogController {

    private final ExecutionLogRepository logRepository;

    @GetMapping
    public List<ExecutionLog> listLogs(
            @RequestParam(defaultValue = "50") int limit,
            @RequestParam(defaultValue = "0") int page) {
        int clamped = Math.max(1, Math.min(limit, 200));
        int safePage = Math.max(0, page);
        return logRepository.findAllByOrderByCreatedAtDesc(PageRequest.of(safePage, clamped));
    }

    @GetMapping("/paged")
    public Page<ExecutionLog> listLogsPaged(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "25") int size) {
        int safePage = Math.max(0, page);
        int safeSize = Math.max(1, Math.min(size, 100));
        return logRepository.findAll(
                PageRequest.of(safePage, safeSize, Sort.by(Sort.Direction.DESC, "createdAt"))
        );
    }
}
