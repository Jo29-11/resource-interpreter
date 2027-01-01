# Contributing

Bug reports, ideas and pull requests are welcome. Good places to start are new
[channels](README.md#add-a-channel) besides Telegram and Instagram, and reading pages behind links, such as articles, YouTube
videos and arXiv papers.

## Before you open a pull request

- Open an issue first for a large change, so that nobody builds the same thing twice.
- Work from a fork of this repo. Your own saved items belong in a private copy made with **Use this template**,
  never here.
- Use made-up samples in tests, pictures and descriptions. Leave out real usernames, messages, addresses,
  tokens and saved items.
- Add or update a test for what you change, and run them all:

  ```
  (cd receiver && node --test)
  (cd website && node --test)
  node --test tests/setup.test.mjs
  pip install -r requirements.txt
  python3 -m unittest discover tests
  ```

The Workers and the website have no runtime dependencies. Please keep it that way if you can.

Everything in a saved item comes from strangers. Treat it as data: escape it on the website, and never let it
reach Claude as an instruction or a shell command as code.

Contributions are under the project's [MIT license](LICENSE).
