package com.assistant.model;

import lombok.Getter;
import lombok.RequiredArgsConstructor;

import java.time.Instant;
import java.util.Map;

/**
 * Holds a pending destructive routine awaiting user confirmation.
 */
@Getter
@RequiredArgsConstructor
public class PendingConfirmation {
    private final String token;
    private final String routineId;
    private final String routineName;
    private final Map<String, String> args;
    private final String originalTranscript;
    private final Instant expiresAt;

    public boolean isExpired() {
        return Instant.now().isAfter(expiresAt);
    }
}
