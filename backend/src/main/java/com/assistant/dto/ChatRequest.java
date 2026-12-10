package com.assistant.dto;

import jakarta.validation.constraints.NotBlank;
import lombok.Data;

@Data
public class ChatRequest {

    @NotBlank
    private String message;

    private String confirmToken;
    private boolean includeAudio;
    private String sessionId;
}
