package com.anikamalhotra.listening_party.sync;

// Host → server: "do this to the room's playback".
//   PLAY with trackUri    = start that track (this is also how you skip to a new song)
//   PLAY without trackUri = resume where the room was paused
//   PAUSE                 = pause (the server works out the position itself)
//   SEEK with positionMs  = jump to that position
public record ControlMessage(Action action, String trackUri, Long positionMs) {
    public enum Action { PLAY, PAUSE, SEEK }
}
