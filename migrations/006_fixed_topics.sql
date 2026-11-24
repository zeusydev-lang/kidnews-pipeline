-- 006_fixed_topics.sql
-- Stories now use one of 7 fixed topics (core/topics.py), so the website can
-- filter by topic. Before this, the model wrote any 1-3 words, and 9
-- published stories had 8 different topics.
-- Safe to run more than once. Apply with: uv run python migrations/migrate.py

-- 1. Map the free-text topics already stored onto the fixed list.
--    Production values first, then the ones scripts/seed_dev.py uses.
update stories
   set topic = case topic
       when 'Weather and floods'               then 'Water'
       when 'Deserts and plants'               then 'Land and plants'
       when 'Peatlands and carbon'             then 'Land and plants'
       when 'Coastal forests'                  then 'Oceans and coasts'
       when 'Ozone layer'                      then 'Air and climate'
       when 'Satellites and Earth observation' then 'Earth from space'
       when 'Forests'                          then 'Land and plants'
       when 'Volcanoes'                        then 'Land and plants'
       when 'Oceans'                           then 'Oceans and coasts'
       else topic
   end
 where topic is not null
   and topic not in ('Weather', 'Water', 'Oceans and coasts', 'Ice and snow',
                     'Land and plants', 'Air and climate', 'Earth from space');

-- 2. Only accept the fixed topics from now on. If an old topic isn't mapped
--    above, adding this constraint fails and the whole file is rolled back:
--    add a line to the mapping and run it again.
alter table stories drop constraint if exists stories_topic_check;
alter table stories add constraint stories_topic_check
    check (topic is null or topic in (
        'Weather', 'Water', 'Oceans and coasts', 'Ice and snow',
        'Land and plants', 'Air and climate', 'Earth from space'
    ));
