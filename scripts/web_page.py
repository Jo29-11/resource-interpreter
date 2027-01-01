"""Read the text of an article or a paper. The pages come from strangers, so only public web servers are reached,
and nothing in a page is run."""

import http.client
import ipaddress
import re
import socket
import subprocess
import tempfile
import urllib.request
from xml.etree import ElementTree

MAX_PAGE_BYTES = 50 * 1024 * 1024
MAX_TEXT = 120_000
MIN_TEXT = 300  # Less than this is a cookie notice or a login page, not an article.
AGENT = "Mozilla/5.0 (compatible; resource-interpreter)"
PAPER = re.compile(r"https://arxiv\.org/abs/((?:[a-z-]+(?:\.[A-Z]{2})?/\d{7})|\d{4}\.\d{4,5})")
ATOM = "{http://www.w3.org/2005/Atom}"


class NotReadable(Exception):
    """The message says why, in words for the user."""


def connect_public(address, timeout=30, source_address=None):
    """Connect only to addresses on the public internet. Checked here, so it also holds after every redirect."""
    host, port = address
    if port not in (80, 443):
        raise OSError("that port isn't used for web pages")
    found = [entry[4][0] for entry in socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)]
    if not found or not all(ipaddress.ip_address(ip).is_global for ip in found):
        raise OSError("that address isn't on the public internet")
    error = None
    for ip in found:
        try:
            return socket.create_connection((ip, port), timeout)
        except OSError as problem:
            error = problem
    raise error


class PublicHTTP(http.client.HTTPConnection):
    def __init__(self, *args, **more):
        super().__init__(*args, **more)
        self._create_connection = connect_public


class PublicHTTPS(http.client.HTTPSConnection):
    def __init__(self, *args, **more):
        super().__init__(*args, **more)
        self._create_connection = connect_public


class HTTPHandler(urllib.request.HTTPHandler):
    def http_open(self, request):
        return self.do_open(PublicHTTP, request)


class HTTPSHandler(urllib.request.HTTPSHandler):
    def https_open(self, request):
        return self.do_open(PublicHTTPS, request)


def fetch(url):
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), HTTPHandler, HTTPSHandler)
    request = urllib.request.Request(url, headers={"user-agent": AGENT, "accept": "text/html,application/pdf,*/*;q=0.5"})
    with opener.open(request, timeout=30) as response:
        content = response.read(MAX_PAGE_BYTES + 1)
    if len(content) > MAX_PAGE_BYTES:
        raise NotReadable("The page is too large.")
    return content


def pdf_text(content):
    with tempfile.NamedTemporaryFile(suffix=".pdf") as file:
        file.write(content)
        file.flush()
        result = subprocess.run(["pdftotext", "-enc", "UTF-8", "-nopgbrk", file.name, "-"], capture_output=True, timeout=120)
    return result.stdout.decode("utf-8", "replace").strip()


def article(content, url):
    """Return the title, author and text of a web page, without its menus and advertising."""
    import trafilatura  # Only installed where links are opened.

    found = trafilatura.bare_extraction(content, url=url, include_comments=False, with_metadata=True)
    if not found:
        return None, None, ""
    return found.title, found.author, (found.text or "").strip()


def paper_details(number):
    """Return a paper's title, authors and abstract from arXiv's own service."""
    entry = ElementTree.fromstring(fetch(f"https://export.arxiv.org/api/query?id_list={number}&max_results=1")).find(f"{ATOM}entry")
    words = lambda name: " ".join((entry.findtext(f"{ATOM}{name}") or "").split())
    authors = [name.text for name in entry.iterfind(f"{ATOM}author/{ATOM}name")]
    shown = ", ".join(authors[:3]) + (f" and {len(authors) - 3} others" if len(authors) > 3 else "")
    return words("title"), shown, words("summary")


def read(url):
    """Return the page's caption, author and text. Raises NotReadable if there is nothing to read."""
    paper = PAPER.fullmatch(url)
    title = author = abstract = None
    try:
        if paper:
            try:
                title, author, abstract = paper_details(paper[1])
            except (OSError, AttributeError, ElementTree.ParseError):
                pass  # The paper itself also holds all of this.
        content = fetch(f"https://arxiv.org/pdf/{paper[1]}" if paper else url)
        if content.startswith(b"%PDF-"):
            text = pdf_text(content)
        else:
            title, author, text = article(content, url)
    except (OSError, ValueError, http.client.HTTPException, subprocess.SubprocessError) as error:
        code = getattr(error, "code", None)
        if code in (401, 402, 403, 429):
            raise NotReadable("The website doesn't let programs open this page, or it needs a login.") from error
        if code in (404, 410):
            raise NotReadable("The page doesn't exist.") from error
        raise NotReadable("The page could not be opened.") from error
    if len(text) < MIN_TEXT:
        raise NotReadable("The page opened, but it held no article text. It may need a login or a subscription.")
    return "\n\n".join(filter(None, [title, abstract])) or None, author or None, text
