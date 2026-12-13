# AI log

**Tool used:** Claude (Anthropic), for almost all of the build. **My part:** the business idea and brand (Glow Beauty, a cosmetics shop with a physical store, an online shop and loyalty cards), the problem statement, checking the results, and getting it live on Supabase, GitHub and Vercel.

## 1. What I asked for and got straight away
I gave Claude the brief, the technical guide and my business idea, and asked it to build the CRM. It produced the data model, three synthetic source files with deliberate errors (plus a list of exactly which errors were injected), the identity resolution rule, the screens, the segments and the documentation. It also wrote a script that checks the identity rule against the list of injected errors: 0 people wrongly merged.

## 2. What it got confidently wrong, and how I caught it
- **The live site showed wrong numbers with no error.** Once deployed on Vercel, the overview page said **"0 online emails"** and the revenue was **"NaN €"**, and the site kept loading. Nothing crashed: the page looked finished. I noticed because those numbers did not match the ones I had seen before (287 online emails, €39,645 of revenue). The cause was the connection to Supabase: several database queries sent at the same time through the Supabase connection pooler got their results mixed up. The fix was to send one query at a time per connection. After that the numbers were correct again. Lesson: a wrong number that looks plausible is more dangerous than an error message.
- **The database files did not run in Supabase.** The seed files that load the data were generated with a tool that adds a special line (`\restrict …`) at the top. Supabase's SQL Editor rejected it with a syntax error. It had been tested locally, where that line works, but not where I was actually going to use it. The line was removed and the files loaded correctly (458 people, as expected).
- **During the build** (caught by Claude's own check against the error list, before I saw it): the "same name and same city" rule found 6 suspicious pairs when the injected errors said there should be 13, because two steps of the rule ran in the wrong order. Again no error, just a lower number.

## 3. What I did or decided myself
- Chose the business and the brand, and wrote the problem it solves.
- Set up Supabase, loaded the database and checked the counts myself (470 contacts, 458 people, 825 tickets, 6 segments).
- Deployed it on Vercel and checked the live site against the expected numbers. That is how the "0 online emails / NaN €" problem was found.

## 4. What I now understand that I did not before
What GitHub is (where the code lives and its history is kept), what Vercel is (it turns that code into a public web address and updates it every time the code changes) and what a CRM really is. It is not a list of customers. It is one record per real person built from several sources that each describe that person differently, with a written rule that decides when two records are the same person, and consent that decides who can be contacted.
