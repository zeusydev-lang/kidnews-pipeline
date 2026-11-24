"""The fixed topic list: the agent, the models, the prompt and the database agree."""

import os
import re
from pathlib import Path

import psycopg
import pytest
from pydantic import ValidationError

from agent.outputs import StoryOutput
from agent.prompts import STORY_INSTRUCTIONS
from core import stories
from core.topics import TOPICS

ROOT = Path(__file__).resolve().parent.parent
MIGRATION = ROOT / "migrations" / "006_fixed_topics.sql"

STORY = {
    "kid_title": "A title",
    "summary": "A summary.",
    "body": "A body.",
    "topic": "Weather",
    "concepts": [
        {"name": "One", "explanation": "First idea."},
        {"name": "Two", "explanation": "Second idea."},
    ],
    "glossary": [{"term": "Body", "definition": "The main text."}],
}


def test_seven_distinct_topics() -> None:
    assert len(TOPICS) == 7
    assert len(set(TOPICS)) == 7


@pytest.mark.parametrize("topic", TOPICS)
def test_story_output_accepts_every_topic(topic: str) -> None:
    assert StoryOutput.model_validate(STORY | {"topic": topic}).topic == topic


@pytest.mark.parametrize("topic", ["Forests", "weather", "Ozone layer", ""])
def test_story_output_refuses_other_topics(topic: str) -> None:
    with pytest.raises(ValidationError):
        StoryOutput.model_validate(STORY | {"topic": topic})


def test_schema_sent_to_the_model_lists_the_topics() -> None:
    schema = StoryOutput.model_json_schema()
    assert schema["properties"]["topic"]["enum"] == list(TOPICS)


def test_prompt_names_every_topic() -> None:
    for topic in TOPICS:
        assert f'"{topic}"' in STORY_INSTRUCTIONS


def test_migration_constraint_matches_the_list() -> None:
    """The database check and core/topics.py must list the same topics."""
    sql = MIGRATION.read_text(encoding="utf-8")
    constraint = sql[sql.index("add constraint stories_topic_check") :]
    assert set(re.findall(r"'([^']+)'", constraint)) == set(TOPICS)


def test_migration_maps_old_topics_onto_the_list() -> None:
    sql = MIGRATION.read_text(encoding="utf-8")
    for old, new in re.findall(r"when '([^']+)'\s+then '([^']+)'", sql):
        assert new in TOPICS, f"{old!r} maps to {new!r}, which isn't a topic"


@pytest.mark.db
@pytest.mark.usefixtures("clean_db")
def test_database_refuses_other_topics(make_draft) -> None:
    story_id = stories.save_draft(make_draft(1, topic="Weather"))

    with (
        psycopg.connect(os.environ["DATABASE_URL"]) as conn,
        pytest.raises(psycopg.errors.CheckViolation),
    ):
        conn.execute("update stories set topic = 'Forests' where id = %s", (story_id,))
