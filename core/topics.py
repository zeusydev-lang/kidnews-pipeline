"""The fixed list of story topics.

The agent must pick one of these, the website's topic filter shows them, and
the database only accepts these values (migrations/006_fixed_topics.sql).
Change the list here and in that migration together.
"""

from typing import Literal, get_args

Topic = Literal[
    "Weather",
    "Water",
    "Oceans and coasts",
    "Ice and snow",
    "Land and plants",
    "Air and climate",
    "Earth from space",
]

TOPICS: tuple[str, ...] = get_args(Topic)
