{{--
    WHO NEEDS A PERSON, in the header of the lobby and of both floor pages (`docs/design/FLOOR.md` § 4.4): the count, and
    behind it each agent with its floor. `public/js/wire/needs-person.js` writes it with the browser tab's title, off one
    list; it is hidden while nobody needs a person and while the page cannot say.
--}}
<details id="attention" class="attention" hidden>
    <summary id="attention-count" aria-live="polite"></summary>
    <ul id="attention-list" aria-label="Agents that need a person"></ul>
</details>
