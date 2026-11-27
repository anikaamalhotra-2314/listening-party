package com.anikamalhotra.listening_party.room.dto;
import com.anikamalhotra.listening_party.room.Room;
import com.anikamalhotra.listening_party.room.Participant;

public record CreateRoomResponse(Room room, Participant host) {}
