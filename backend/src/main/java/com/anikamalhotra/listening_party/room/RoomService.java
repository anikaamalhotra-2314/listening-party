package com.anikamalhotra.listening_party.room;

import com.anikamalhotra.listening_party.room.dto.CreateRoomResponse;
import com.anikamalhotra.listening_party.room.dto.RoomDetails;
import java.time.Instant;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class RoomService {
    private final RoomRepository roomRepository;
    private final ParticipantRepository participantRepository;

    public RoomService(RoomRepository roomRepository, ParticipantRepository participantRepository) {
        this.roomRepository = roomRepository;
        this.participantRepository = participantRepository;
    }

    public CreateRoomResponse createRoom(String displayName) {
        // 1. Save the room first so Mongo assigns it an id.
        Room room = new Room();
        room.setCurrentPositionMs(0);
        room.setLastUpdatedAt(Instant.now());
        room = roomRepository.save(room);

        // 2. Create the host participant pointing at that room.
        Participant host = new Participant();
        host.setRoomId(room.getId());
        host.setDisplayName(displayName);
        host.setRole(Role.HOST);
        host = participantRepository.save(host);

        // 3. Now that the host has an id, record it on the room (save with an id = update).
        room.setHostId(host.getId());
        room = roomRepository.save(room);

        return new CreateRoomResponse(room, host);
    }

    public Participant joinRoom(String roomId, String displayName) {
        findRoomOr404(roomId);

        Participant listener = new Participant();
        listener.setRoomId(roomId);
        listener.setDisplayName(displayName);
        listener.setRole(Role.LISTENER);
        return participantRepository.save(listener);
    }

    public RoomDetails getRoom(String roomId) {
        Room room = findRoomOr404(roomId);
        return new RoomDetails(room, participantRepository.findByRoomId(roomId));
    }

    // Shared lookup: returns the room, or responds to the client with 404 Not Found.
    private Room findRoomOr404(String roomId) {
        return roomRepository.findById(roomId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Room not found"));
    }
}
