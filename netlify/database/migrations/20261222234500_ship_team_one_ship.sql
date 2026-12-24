-- Each ship is a workspace of its own. The ship team works on exactly one ship and sees nothing of the others.
-- Management, executives and the admin have the whole fleet, so no ship is written down for them.

-- The activity list is shown to a ship team only for its own ship. Everything that happened before there were several ships
-- happened on Connect, also the entries about people (the step before left those without a ship).
UPDATE activity SET ship = 'connect' WHERE ship = '';
