package com.anikamalhotra.listening_party.room.dto;

import com.anikamalhotra.listening_party.room.Participant;
import com.anikamalhotra.listening_party.room.Room;
import java.util.List;

public record RoomDetails(Room room, List<Participant> participants) {}
