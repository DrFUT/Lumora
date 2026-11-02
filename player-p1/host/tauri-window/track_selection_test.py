import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from track_selection import command_for_track


class TrackSelectionTests(unittest.TestCase):
    def test_audio_track_maps_to_audio_property(self):
        self.assertEqual(
            command_for_track([{"id": 1, "type": "video"}, {"id": 2, "type": "audio"}], 2, "audio"),
            ("set", "aid", "2"),
        )

    def test_subtitle_track_maps_to_subtitle_property(self):
        self.assertEqual(command_for_track([{"id": 3, "type": "sub"}], 3, "sub"), ("set", "sid", "3"))

    def test_track_type_disambiguates_shared_mpv_ids(self):
        self.assertEqual(command_for_track([{"id": 1, "type": "video"}, {"id": 1, "type": "audio"}], 1, "audio"), ("set", "aid", "1"))

    def test_unknown_or_video_track_is_rejected(self):
        with self.assertRaisesRegex(ValueError, "track_not_found"):
            command_for_track([], 2, "sub")
        with self.assertRaisesRegex(ValueError, "track_not_found"):
            command_for_track([{"id": 2, "type": "video"}], 2, "sub")

    def test_track_id_must_be_a_positive_integer(self):
        for value in (0, -1, True, "2"):
            with self.subTest(value=value):
                with self.assertRaisesRegex(ValueError, "track_id_invalid"):
                    command_for_track([], value, "sub")
        with self.assertRaisesRegex(ValueError, "track_type_invalid"):
            command_for_track([], 1, "video")

    def test_subtitle_none_disables_subtitles(self):
        self.assertEqual(command_for_track([{"id": 1, "type": "sub"}], None, "sub"), ("set", "sid", "no"))
        with self.assertRaisesRegex(ValueError, "track_id_invalid"):
            command_for_track([], None, "audio")


if __name__ == "__main__":
    unittest.main()
