import importlib.util
import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
_SPEC = importlib.util.spec_from_file_location("wildcard_studio_backend", ROOT / "nodes.py")
nodes = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(nodes)


class ResolverTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls._tmp = tempfile.TemporaryDirectory()
        tmp_path = Path(cls._tmp.name)
        wild = tmp_path / "wild"
        (wild / "hair").mkdir(parents=True)
        (wild / "hair" / "short.txt").write_text(
            "# comment\nbob cut\npixie cut\n\nbuzz cut\n", encoding="utf-8"
        )
        (wild / "hair" / "long.txt").write_text("long waves\nlong straight\n", encoding="utf-8")
        (wild / "mood.txt").write_text("happy\ncalm\n", encoding="utf-8")
        (wild / "nested.txt").write_text("a __mood__ day\n{red | blue}\n", encoding="utf-8")
        (wild / "cycle_a.txt").write_text("A __cycle_b__\n", encoding="utf-8")
        (wild / "cycle_b.txt").write_text("B __cycle_a__\n", encoding="utf-8")
        (wild / "sets.yaml").write_text(
            "sets:\n  colors:\n    - crimson\n    - teal\n  sizes: [small, large]\n",
            encoding="utf-8",
        )
        cls.library = nodes.build_library([("test", wild)])
        cls.wild_path = wild
        cls.tmp_path = tmp_path

    @classmethod
    def tearDownClass(cls):
        cls._tmp.cleanup()

    def test_library_dedupes_keys(self):
        one = self.tmp_path / "one"
        two = self.tmp_path / "two"
        one.mkdir(exist_ok=True)
        two.mkdir(exist_ok=True)
        (one / "Shared.txt").write_text("from one\n", encoding="utf-8")
        (two / "shared.txt").write_text("from two\n", encoding="utf-8")
        (two / "only.txt").write_text("only here\n", encoding="utf-8")
        lib = nodes.build_library([("one", one), ("two", two)])
        self.assertEqual(set(lib["entries"]), {"shared", "only"})
        self.assertEqual(lib["entries"]["shared"]["source"], "one")
        self.assertEqual(nodes.preview_wildcard("only", lib)["sample_lines"], ["only here"])

    def test_yaml_entries_are_flattened(self):
        self.assertTrue({"sets/colors", "sets/sizes"} <= set(self.library["entries"]))
        self.assertEqual(self.library["entries"]["sets/colors"]["choices"], ["crimson", "teal"])
        self.assertEqual(
            nodes.preview_wildcard("sets/sizes", self.library)["sample_lines"],
            ["small", "large"],
        )

    def test_txt_preview_ignores_comments_and_blank_lines(self):
        preview = nodes.preview_wildcard("hair/short", self.library)
        self.assertEqual(preview["count"], 3)
        self.assertEqual(preview["sample_lines"], ["bob cut", "pixie cut", "buzz cut"])
        self.assertEqual(preview["wildcard"], "__hair/short__")

    def test_group_is_random_but_deterministic_per_seed(self):
        doc = {
            "version": 1,
            "sequence": [
                {
                    "type": "group",
                    "id": "hair-group",
                    "name": "hair",
                    "options": [
                        {"type": "wildcard", "key": "hair/short"},
                        {"type": "wildcard", "key": "hair/long"},
                        {"type": "text", "text": "bald"},
                    ],
                }
            ],
        }
        first = nodes.resolve_document(doc, seed=7, library=self.library)["prompt"]
        second = nodes.resolve_document(doc, seed=7, library=self.library)["prompt"]
        self.assertEqual(first, second)
        outcomes = {
            nodes.resolve_document(doc, seed=seed, library=self.library)["prompt"]
            for seed in range(60)
        }
        self.assertGreaterEqual(len(outcomes), 2)
        self.assertLessEqual(
            outcomes, {"bob cut", "pixie cut", "buzz cut", "long waves", "long straight", "bald"}
        )

    def test_group_choice_is_stable_when_other_text_changes(self):
        group = {
            "type": "group",
            "id": "fixed-id",
            "name": "",
            "options": [
                {"type": "text", "text": "one"},
                {"type": "text", "text": "two"},
                {"type": "text", "text": "three"},
            ],
        }
        a = nodes.resolve_document(
            {"sequence": [{"type": "text", "text": "x"}, group]}, seed=11, library=self.library
        )
        b = nodes.resolve_document(
            {"sequence": [{"type": "text", "text": "completely different words"}, group]},
            seed=11,
            library=self.library,
        )
        self.assertEqual(a["selections"][0]["chosen"], b["selections"][0]["chosen"])

    def test_picks_survive_inserting_text_before_them(self):
        group = {
            "type": "group",
            "id": "stable-group",
            "name": "",
            "options": [{"type": "text", "text": text} for text in ("a", "b", "c", "d", "e")],
        }
        wildcard = {"type": "wildcard", "key": "hair/short"}
        before = nodes.resolve_document({"sequence": [group, wildcard]}, seed=5, library=self.library)
        after = nodes.resolve_document(
            {"sequence": [{"type": "text", "text": "new prefix, "}, group, wildcard]},
            seed=5,
            library=self.library,
        )
        before_groups = [s for s in before["selections"] if s["kind"] == "group"]
        after_groups = [s for s in after["selections"] if s["kind"] == "group"]
        self.assertEqual(before_groups[0]["chosen"], after_groups[0]["chosen"])
        self.assertEqual(after["prompt"], f"new prefix, {before['prompt']}")

    def test_wildcards_expand_nested_tokens_and_choices(self):
        result = nodes.resolve_document(
            {"sequence": [{"type": "wildcard", "key": "nested"}]}, seed=3, library=self.library
        )
        self.assertNotIn("__", result["prompt"])
        self.assertIn(result["prompt"], {"a happy day", "a calm day", "red", "blue"})

    def test_raw_tokens_and_choice_syntax_in_text(self):
        prompt = nodes.resolve_document(
            {"sequence": [{"type": "text", "text": "style: {cinematic | anime}, mood: __mood__"}]},
            seed=1,
            library=self.library,
        )["prompt"]
        self.assertIn(
            prompt,
            {
                "style: cinematic, mood: happy",
                "style: cinematic, mood: calm",
                "style: anime, mood: happy",
                "style: anime, mood: calm",
            },
        )

    def test_missing_and_cyclic_wildcards_leave_a_warning(self):
        result = nodes.resolve_document(
            {"sequence": [{"type": "text", "text": "__missing__ __cycle_a__"}]},
            seed=0,
            library=self.library,
        )
        self.assertTrue(result["prompt"].startswith("__missing__ "))
        self.assertTrue(any("missing" in warning for warning in result["warnings"]))
        self.assertTrue(any("Cycle" in warning for warning in result["warnings"]))

    def test_plain_text_and_empty_documents(self):
        self.assertEqual(nodes.resolve_document("", seed=0, library=self.library)["prompt"], "")
        self.assertEqual(
            nodes.resolve_document("just text", seed=0, library=self.library)["prompt"], "just text"
        )
        raw = json.dumps({"version": 1, "sequence": [{"type": "wildcard", "key": "mood"}]})
        node = nodes.WildcardPromptStudio()
        with mock.patch.object(nodes, "get_library", return_value=self.library) as get_library:
            self.assertIn(
                node.build(seed=0, prompt_json=raw, wildcard_folder=str(self.wild_path))[0],
                {"happy", "calm"},
            )
            self.assertEqual(node.build(seed=0, prompt_json=raw)[0], "__mood__")
            get_library.assert_called_once_with(str(self.wild_path))

    def test_library_requires_explicit_folders_and_caches_per_folder(self):
        other = self.tmp_path / "other"
        other.mkdir(exist_ok=True)
        (other / "only.txt").write_text("only here\n", encoding="utf-8")
        lib_a = nodes.get_library(str(self.wild_path))
        lib_b = nodes.get_library(str(other))
        self.assertIn("mood", lib_a["entries"])
        self.assertEqual(set(lib_b["entries"]), {"only"})
        self.assertEqual(lib_b["folder"], str(other.resolve()))
        self.assertEqual(nodes.library_payload(lib_b)["folder"], str(other.resolve()))
        with self.assertRaises(FileNotFoundError):
            nodes.get_library(str(self.tmp_path / "does-not-exist"))
        with self.assertRaises(ValueError):
            nodes.get_library("")
        unresolved = nodes.resolve_document("__mood__", folder="")
        self.assertEqual(unresolved["prompt"], "__mood__")
        self.assertTrue(any("not found" in warning for warning in unresolved["warnings"]))

    def test_folder_listing_browses_directories(self):
        listing = nodes.folder_listing(str(self.wild_path))
        self.assertEqual(listing["path"], str(self.wild_path.resolve()))
        self.assertIn("hair", [item["name"] for item in listing["directories"]])
        self.assertEqual(listing["direct_wildcard_count"], 5)
        self.assertIn("mood.txt", listing["direct_sample"])
        hair = nodes.folder_listing(listing["directories"][0]["path"])
        self.assertEqual(hair["parent"], str(self.wild_path.resolve()))
        self.assertIn("short.txt", hair["direct_sample"])
        with self.assertRaises(FileNotFoundError):
            nodes.folder_listing(str(self.wild_path / "nope"))

    def test_coerce_document_normalizes_group_options(self):
        doc = nodes.coerce_document(
            {
                "sequence": [
                    {"type": "group", "options": ["__hair/short__", "smiling"]},
                    {"type": "group", "options": []},
                    "nonsense",
                ]
            }
        )
        self.assertEqual(len(doc["sequence"]), 1)
        self.assertEqual(
            doc["sequence"][0]["options"],
            [
                {"type": "wildcard", "key": "hair/short"},
                {"type": "text", "text": "smiling"},
            ],
        )


if __name__ == "__main__":
    unittest.main()
