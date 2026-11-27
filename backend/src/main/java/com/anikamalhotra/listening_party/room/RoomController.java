package com.anikamalhotra.listening_party.room;

import com.anikamalhotra.listening_party.room.dto.CreateRoomRequest;
import com.anikamalhotra.listening_party.room.dto.CreateRoomResponse;
import com.anikamalhotra.listening_party.room.dto.JoinRoomRequest;
import com.anikamalhotra.listening_party.room.dto.RoomDetails;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/rooms")
public class RoomController {
    private final RoomService roomService;

    public RoomController(RoomService roomService) {
        this.roomService = roomService;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public CreateRoomResponse create(@RequestBody CreateRoomRequest req) {
        return roomService.createRoom(req.displayName());
    }

    @PostMapping("/{id}/join")
    public Participant join(@PathVariable String id, @RequestBody JoinRoomRequest req) {
        return roomService.joinRoom(id, req.displayName());
    }

    @GetMapping("/{id}")
    public RoomDetails get(@PathVariable String id) {
        return roomService.getRoom(id);
    }
}
