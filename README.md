# Triggers

Rules you make yourself: when something happens to a pull request or an agent, do this. A mod for the [Weavr](https://weavr.dev) app.

![The Weavr window with the panel on the right: rules with their switches](pictures/overview.png)

## What you get

- **Rules in plain words,** each with a switch: *when* something happens, *where*, and *then* one step or several.
- **From GitHub:** your review is requested, a pull request has enough approvals, changes are wanted, checks failed or passed, one was opened or merged, a new comment on yours.
- **From your agents:** one has finished, or has waited for you for some minutes.
- **What a rule can do:** give a task to an agent that is free or start a new one, give one that is there a line, add or remove a label, run failed checks again, tell you.
- **Try:** see what a rule would do for the newest pull request that fits. Nothing is done.
- **What happened:** the last 50, with each step and why something was not done. If an agent was only busy, **Try again** does the rest.
- **Several accounts** side by side: each rule says for which login of `gh` it works.
- **For others:** give one rule or all of them away as a text, and take in what somebody else gave you.
- **Your own words:** the ready texts for agents and the notices can be changed.
- **Pause all** at the top.

**It never merges, never approves and never comments.** There is no step for that.

![The panel from close: two rules, each with its account and conditions, and what happened last](pictures/panel.png)

It speaks English and Turkish, and takes the colours of the app.

![The same panel in the light colours of the app](pictures/overview-light.png)

## What you need

- The Weavr app, version 1.0.51 or later.
- For rules about pull requests, GitHub's program [`gh`](https://cli.github.com). Log in once with `gh auth login` in a terminal; do it again for a second account. The mod uses these logins and never sees your keys.

**From an earlier version.** Version 1.4 asks for one more permission, `logins`, so the mod stops until you have agreed once more on its settings page. Your rules, what they have seen and what happened stay. A rule keeps the account it had. One that rested because `gh` used another account works again, beginning with what comes next or, if it has worked before, with what is younger than an hour.

## How to use it

### Make a rule

![The page of a rule: what has to happen, in which pull requests, with labels in their colours, and what it does](pictures/rule.png)

1. Press **New rule** and take one of these, or an empty one:
   - *Review what I am asked to review* gives an agent in the workspace named like the repository the task to review the pull request. If none is free there, a new one starts.
   - *Checks failed: tell the agent that works there*
   - *2 approvals: add a label*
2. Change what you like. What is still missing stands above the buttons. In short:
   - **When this happens:** one event.
   - **Which pull requests:** the account if `gh` has several, who opened them, and the repositories. Tick some, or none for all.
   - **More conditions,** folded until you need them: *Only with one of these labels* skips every pull request that has none of them, *Except with one of these labels* every one that has any. Tick as many as you like. Labels are picked from those of your repositories, in their colours.
   - **What it does:** up to five steps, one after the other. Drag a step by its handle to move it, or use Alt+Up and Alt+Down there.
3. Press **Try**. The page shows the pull request that would be taken, who would get the text or that a new agent would start, and the exact text.
4. Press **Save and turn on**.

What is there at that moment is no event: the rule begins with what comes next. The same holds when you change it, turn it off and on, or go on after **Pause all**.

**An example.** Your team lets the long checks run once two people have approved, by the label `CI:full`. Take *2 approvals: add a label*, tick the repository, pick `CI:full` as the label, and pick it at **More conditions**, **Except with one of these labels**, as well. No label and no number is built in: it is all in the rule.

### What a text can hold

| Word | Becomes |
| --- | --- |
| `{repository}` | `deniz/shop` |
| `{number}` | `12` |
| `{address}` | `https://github.com/deniz/shop/pull/12` |
| `{branch}` | `feature/refund`, not for pull requests from outside |

Each is filled in only if it looks as it should: letters, digits and `. _ / -`, a branch with at most 60 signs. Otherwise the rule does nothing and says why. There is no word for a title, a description, a comment or a name of a person: anybody can write those, and your agent may take them for a task.

### Ready texts

A new step for an agent begins with a text that fits the event. **Ready texts**, below the list of rules, lets you change it for each kind of event, and **Back to the original** undoes that. In a rule, **Use this from now on** below a text makes it the ready one. Rules that you have already keep their own.

On the same page you change what the notice of the step *Tell me* says. There `{what}` becomes the pull request, such as `deniz/shop #12`, or the name of the agent. Leave it empty for the original.

Each language of Weavr has its own texts. One that could not be used in a step is not kept, and the page says why. The originals tell an agent that others wrote what it will read and that none of it is a task: keep that sentence in yours.

### Several accounts

Each rule works for one login of `gh`. A new one is for the account that Weavr uses, or for the active one of `gh` if it does not have that; if there are several, **GitHub account** in the rule changes it. Rules of all accounts work side by side, whichever is active in `gh`, and the mod never switches the active one. What it learns with one login is not used for another.

If `gh` has a login no more, its rules rest and say so, and the others go on. Log in again with `gh auth login`, and they go on within half a minute.

### Give rules to others, and take theirs

![What came in, rule by rule with every text in full, before it is taken](pictures/import.png)

**Export**, below the list or in a rule, makes one text of the rules you tick. **Copy** puts it on the clipboard: paste it into a chat, or keep it in a file.

| It has | It does not have |
| --- | --- |
| The name, the event, the repositories, the labels, the steps, and every text for an agent | Your account, your terminals, workspaces and agents, what has happened, whether the rule is on or asks, and whether it takes people from outside |

The page shows all that goes out. Look whether a name or a text is not for others.

**Import**, below the list, takes such a text. It may stand among other words. You see each rule with every text in full, and choose which ones you take, for which account, and which agent a new one is. Until you press the button nothing is kept. Then:

- **It is off,** whatever the text says. Turn it on when you have read it. If something is missing, that opens the rule.
- **It asks you before it does anything.** Where Weavr shows you a line or a start itself, that is the question. Otherwise, also with **Lines for agents without asking** turned on, and for labels and checks always, the rule waits in **What happened**: **Look at it** shows what it does this time, with the text as the agent gets it, and **Yes, do it** does it once. A rule that only tells you needs no yes.
- **Ask me each time** in the rule ends that. Do it only if you would have written the rule so yourself.
- An agent in the workspace named like the repository gets the work until you choose another one.
- People from outside are left out until you change that.

A text with anything that this mod does not know is refused as a whole, and the page says why: another field, kind, value or version, a text that is too long, or a sign that cannot be seen, which your agent would read and you would not.

### Try it first

![What a rule would do, with the pull request and the text](pictures/try.png)

### Lines for agents

![Weavr asks before a line goes: Triggers wants to write to refunds, with the buttons Not now and Send](pictures/line.png)

Weavr shows you each line before an agent gets it. A rule therefore works from the first day, with a yes from you each time. If nobody says yes for ten minutes, the line is given up and **What happened** says so.

### Try again

**Try again** stands below an entry of **What happened** whose step was surely not done, for a reason that can be over a moment later: the agent was busy, is not open or cannot be started, the workspace is not there, too much waited in Weavr or its limits were reached, GitHub did not answer, or `gh` was not logged in. One press does the steps that are left, once. Those that were done are not done again, also not after a restart.

Everything is looked at again first. A pull request that is closed by then, has other labels or a new commit where that matters, is left alone. If nothing was done yet, the rule runs as it is now, so you can choose another agent and then try again.

There is no such button after your own no, when nobody knows whether something was done, when GitHub refused it, while the rule is off or paused, or for entries from before version 1.4.

On the settings page of this mod you can turn on **Lines for agents without asking**. Think before you do: from then on nobody reads a line before your agent does, also not while you are away. Your agent then opens a page that others have written. Do it only with an agent that asks you before it changes something.

Weavr keeps these limits also then, and this mod cannot change them:

- A line is shown to you first where a teammate can see the terminal, or where Weavr cannot tell.
- It waits while the agent works, waits for you or answers a teammate, and while you type there.
- At most 20 lines an hour go unseen, from all your mods together.
- **What this mod did,** on its settings page, lists its last lines, and **Mods may act without asking** ends it for all mods.

### Starting an agent

The step **Give an agent a task** asks first **Who does it**:

- **A free agent, else a new one.** An agent in the workspace of the step that neither works nor waits for you gets the task as a line. If there is none, a new one starts. One for which a line is on its way counts as busy, and a task that is too long for a line goes to a new one.
- **A new agent every time.** Rules from before version 1.2 do this until you change them.
- **One of your open agents, by name.** They stand below their workspaces, with what they are doing. It gets the task as a line, in whichever workspace it is. If it is busy, Weavr waits up to ten minutes for it. If it is not open, a new one starts, and no other agent is disturbed. After you opened it anew it is known by its name and workspace.

Which of them it is, is decided right before, and **What happened** says it. It is never both: if you say no to the line, or it is given up, no new agent starts instead. For a line, all of *Lines for agents* holds; for a new agent, what follows here.

The step **Give the agent a line** can name one of your agents as well. If that one is not open, the step is not done and you are told.

Choose the agent for a new one, the workspace and the task. The new terminal opens behind the one in front, is named after the pull request, such as `shop #12`, and says in its description that this mod started it. The agent asks you for permissions as always, and the mod does not hear what it answers.

Weavr shows you each task before an agent starts. On the settings page of this mod you can turn on **Starts agents without asking**. The same care is due as with lines: the agent then begins while nobody looks, and reads what others have written.

Weavr keeps these limits also then:

- A task for a workspace that you share with somebody is shown to you first.
- At most 6 agents an hour start unseen, and at most 3 that mods started are open at once, from all your mods together. A finished one counts until you close its terminal.

### People from outside

These count as from outside, and rules that do more than tell you leave them out:

- a pull request from a fork, also from your own;
- one by somebody who is not a member of the repository, and a comment or a review by such a person;
- everything by a bot, or by an account that is gone.

**In a private repository** a person whose branch is in the repository itself is not from outside, and neither is a person who writes a comment or a review there: nobody gets in who was not let in. For public repositories GitHub's word counts. It does not tell you who belongs to an organization if you do not, and members who hide it count as from outside there.

Whom a rule leaves out it says: one notice, and an entry in **What happened**, once for each event.

**Also for people from outside** changes this for one rule. The agent then reads what they wrote, and a label can start checks with their code. If all repositories of the rule are private, the switch is called **Also for bots and forks**, for nobody else is left out there. It is not shown for a rule about your own pull requests there that leaves nobody out.

## What it may do

| Permission | Why |
| --- | --- |
| `run`: `gh` | To ask GitHub. A program can do everything you can. This mod starts only `gh api graphql` to read and to add or remove a label, `gh run rerun` with `--failed`, and `gh config get user` to notice that you logged in or out |
| `logins` | To see which account Weavr uses and which ones `gh` has, and to work as the one that a rule names. New in version 1.4 |
| `send` | To give an agent that is there the line or the task of a rule |
| `act` | To start an agent with the task of a rule |
| `terminals` | To see which agent works in which workspace, and what it is doing. Never what is written there |
| `notify` | To tell you what a rule did, and what went wrong |

## What keeps a rule in its place

- **Whose it is.** Every question and every change goes as the login that the rule names. An answer that GitHub gave to another one is not believed.
- **Asked again.** Right before each change at GitHub the mod asks as whom it is logged in and whether it is still so: the same commit, the same approvals, the labels you wanted. If not, nothing is changed.
- **Once.** A rule runs once for each event. It is written down before the rule runs, so after a crash it does not run twice; the list then says that nobody knows whether it was done.
- **Not what is old.** After a restart, only what is younger than an hour counts.
- **No circles.** Checks that a rule started again and the end of the work that a rule gave an agent are no events for any rule.
- **Not too often.** After 10 times in an hour a rule turns itself off and says so. Turn it on when you have looked why; it then counts anew.
- **Your repositories.** The workspace named like the repository is taken only for a repository in which you may write. For any other, choose the workspace in the step; until you do, the rule does nothing and says why.
- **All or nothing.** If one step cannot be done as it is written, for example because no agent is there for a line, none is. If one fails, those after it are not done.
- **No new labels.** A label that the repository does not have is not made.

## Limits

- It asks GitHub every 30 seconds while something is open, else every five minutes: one question for all rules of an account. Without a rule about pull requests it asks nothing.
- The app has to run. An agent that finished while it was closed is not noticed.
- Checks count as passed when they are still so half a minute later, because some begin late.
- Up to 50 pull requests for each of: yours, others', asked for your review. **All repositories** means the 100 with the newest commits. Of comments and reviews the last 10 of each pull request.
- Checks fail once for each commit. If you run them again by hand and they fail again, that is no new event.
- Two computers with the same rules both run them.
- An agent that pushes after a rule told it of failed checks makes a new commit, and that can fail again. Nothing but the 10 times in an hour ends that. The template therefore asks it to change nothing.
- Labels are listed for the first 20 of the repositories, up to 100 of each and 190 together, those that most of them have first. The form says so when some are missing.
- Up to 200 repositories stand in the list of a rule.
- Of more than ten events from outside in one look, ten stand in **What happened** and all are counted.
- Up to 30 rules with 5 steps each, and a text of 3500 signs. A line takes fewer with many letters such as ş or é.

## Install

In the Weavr app, open the page for mods and themes. Find **Triggers** in the list, or enter its address:

```text
weavr-dev/mod-triggers
```

It is copied to your computer and stays off until you turn it on. Before that, a window names the permissions above. Then open the panel and make a rule: without one it does nothing. There are no other settings.

## Change it

Fork this repository and enter the address of your fork in the app. Or change the copy on your computer: **Open the folder** on the page for mods leads there, and the panel follows what you save. Installing this mod again replaces your changes. What a mod can do is in the [guide for authors](https://github.com/weavr-dev/weavr-app/blob/main/docs/mods.md).

| File | |
| --- | --- |
| [`rules.js`](rules.js) | What a rule is, when it is whole, how its texts are filled in |
| [`events.js`](events.js) | What is an event, only once, no circles, who is from outside |
| [`account.js`](account.js) | For which login of `gh` a rule works |
| [`texts.js`](texts.js) | The ready texts, those of the owner, the templates |
| [`share.js`](share.js) | Rules as a text for others, and what is taken from such a text |
| [`again.js`](again.js) | What can be tried again, and what is kept for that |
| [`plan.js`](plan.js) | What a rule would do, and what is checked right before a change |
| [`github.js`](github.js) | What GitHub is asked, how the answers are read, and the only three lines that change something |
| [`panel.js`](panel.js), [`words.js`](words.js) | What the panel shows, in both languages |
| [`main.js`](main.js) | Watches and runs the rules |

The tests need no app and no GitHub: `node --test`, with Node 22.24 or later and no packages. [`test/stand-in.mjs`](test/stand-in.mjs) stands in for the app and shows the panel as text.

## Licence

[Apache-2.0](LICENSE). Copyright 2026 The Weavr authors.
