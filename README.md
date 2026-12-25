# High Ownership

> Agency starts things. Ownership finishes them.

A one-page manifesto about accountability in the AI era. A sister idea to [highagency.com](https://highagency.com).

It is a plain static site: one HTML file, one stylesheet and one small script for signing. There is no framework or build step. The scroll reveals use CSS scroll-driven animations. Browsers without support, and visitors who prefer reduced motion, see the same page without them.

## Run it locally

```sh
python3 -m http.server 8000
```

Then open <http://localhost:8000>. `npx serve .` works too.

## Structure

```
index.html                  the page and its meta tags
assets/css/style.css        all styles
assets/js/sign.js           the signature pad, photo clean-up and poster export
assets/fonts/               Inter, self-hosted and subset, with its licence
assets/img/                 favicon and social card
design/og.svg               source for the social card (not deployed)
vercel.json                 clean URLs, cache and security headers
```

The font file only contains Latin characters, arrows and the ticker dot. Fonts are cached for a year, so rename the file if you replace it.

To update the social card, edit `design/og.svg`, open it in a browser through the local server, and save a 1200x630 screenshot as `assets/img/og.png`.

## Signing

Visitors draw a signature or upload a photo of one. The script strips the paper out of the photo, inks the signature onto the last screen, and can export a signed poster. The signature is kept in `localStorage` and never leaves the browser, so nobody else sees it.

## Deploy

Any static host works. The site is not deployed yet.

- **Vercel:** import the repo, choose the "Other" preset, and leave the build command empty. `vercel.json` handles the rest.
- **GitHub Pages:** in Settings → Pages, deploy from the `main` branch, root folder. The headers in `vercel.json` don't apply there.

The canonical and social card URLs point to `https://highownership.com/`, so link previews only show the image once that domain is live.

## Roadmap

Not built yet:

- **Public signatures:** a counter and a wall of everyone who has signed. This needs a backend and moderation.
- **Excuse Translator:** turns an excuse into what an owner would say.
- **Who owns it?:** a vote on who answers for real AI agent mistakes.

## License

Code is [MIT](LICENSE). Inter is under the [SIL Open Font License](assets/fonts/OFL.txt).
