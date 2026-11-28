package com.anikamalhotra.listening_party.chat;

// Anyone → server: what they typed. replyToId is set when the host answers a question.
public record SendChatRequest(String text, String replyToId) {}
