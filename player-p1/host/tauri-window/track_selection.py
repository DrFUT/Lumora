"""Map a validated track id to the only mpv property allowed by P1."""


def command_for_track(track_list, track_id, track_type):
    if track_id is None and track_type == "sub":
        return ("set", "sid", "no")
    if isinstance(track_id, bool) or not isinstance(track_id, int) or track_id <= 0:
        raise ValueError("track_id_invalid")
    if track_type not in ("audio", "sub"):
        raise ValueError("track_type_invalid")
    for track in track_list:
        if not isinstance(track, dict) or track.get("id") != track_id or track.get("type") != track_type:
            continue
        if track_type == "audio":
            return ("set", "aid", str(track_id))
        if track_type == "sub":
            return ("set", "sid", str(track_id))
    raise ValueError("track_not_found")
