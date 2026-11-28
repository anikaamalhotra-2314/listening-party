package com.anikamalhotra.listening_party.room.dto;

// The host ending the party, optionally with a goodbye note for the recap screen
public record EndRoomRequest(String note) {}
