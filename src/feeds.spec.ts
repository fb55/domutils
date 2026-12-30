// Runs tests for feeds

import fs from "node:fs";
import path from "node:path";

import { parseDocument } from "htmlparser2";
import { assert, describe, expect, it } from "vitest";

import { getFeed } from "./feeds.js";

const documents = path.join(import.meta.dirname, "__fixtures__", "Documents");

function parseAtom(contents: string) {
    const xml = `<feed xmlns="http://www.w3.org/2005/Atom"><id>urn:example:feed</id><title>Feed</title><updated>2026-01-01T00:00:00Z</updated>${contents}</feed>`;
    return getFeed(parseDocument(xml, { xmlMode: true }).children);
}

function parseHtml(xml: string) {
    return getFeed(parseDocument(xml, { xmlMode: false }).children);
}

describe("getFeed", () => {
    it.each(fs.readdirSync(documents))("%s", async (name) => {
        const file = await fs.promises.readFile(
            path.join(documents, name),
            "utf8",
        );
        const document = parseDocument(file, { xmlMode: true });
        const feed = getFeed(document.children);

        expect(feed).toMatchSnapshot();
    });

    it("treats a nested item as part of the outer one", () => {
        const n = 100;
        const xml = `<rss><channel>${"<item><title>i</title>".repeat(n)}${'<media:content url="u" />'.repeat(n)}${"</item>".repeat(n)}</channel></rss>`;
        const feed = getFeed(parseDocument(xml, { xmlMode: true }).children);

        expect(feed?.items).toHaveLength(1);
        expect(feed?.items[0].media).toHaveLength(n);
    });

    it("takes the outermost items in HTML mode", () => {
        // In HTML mode, the unclosed metadata element contains the items.
        const xml =
            '<rss><channel><atom:link href="self" /><item><title>first</title><media:group><media:content url="one" /></media:group><item><title>nested</title><media:content url="two" /></item></item><item><title>last</title></item></channel></rss>';
        const feed = getFeed(parseDocument(xml).children);

        expect(feed?.items.map((item) => item.title)).toStrictEqual([
            "first",
            "last",
        ]);
        expect(feed?.items[0].media).toHaveLength(2);
    });

    it("uses rdf:about as the id only in RDF feeds and without a guid", () => {
        const items = `<item rdf:about="a"><guid>g</guid></item><item rdf:about="b"/>`;
        function ids(xml: string) {
            return getFeed(
                parseDocument(xml, { xmlMode: true }).children,
            )?.items.map(({ id }) => id);
        }

        expect(ids(`<rdf:RDF>${items}</rdf:RDF>`)).toStrictEqual(["g", "b"]);
        expect(ids(`<rss><channel>${items}</channel></rss>`)).toStrictEqual([
            "g",
            undefined,
        ]);
    });
});

describe("getFeed RSS metadata", () => {
    it.each([{}, { xmlMode: true }, { xmlMode: true, lowerCaseTags: true }])(
        "reads mixed-case RSS fields with parser options %j",
        (options) => {
            const xml = `<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel>
            <title>Feed</title>
            <lastBuildDate>Tue, 02 Jan 2024 12:00:00 GMT</lastBuildDate>
            <managingEditor> editor@example.com </managingEditor>
            <item><title>Entry</title>
                <pubDate>Mon, 01 Jan 2024 12:00:00 GMT</pubDate>
                <dc:date>2023-01-01T00:00:00Z</dc:date>
            </item>
            <item><title>Another entry</title>
                <pubDate>Wed, 03 Jan 2024 12:00:00 GMT</pubDate>
            </item>
        </channel></rss>`;
            const feed = getFeed(parseDocument(xml, options).children);

            expect(feed).toMatchObject({
                updated: new Date("2024-01-02T12:00:00Z"),
                author: "editor@example.com",
                items: [
                    { pubDate: new Date("2024-01-01T12:00:00Z") },
                    { pubDate: new Date("2024-01-03T12:00:00Z") },
                ],
            });
        },
    );

    it("keeps the dc:date fallback and ignores nested publication dates", () => {
        const xml = `<rss><channel><item>
            <description><pubDate>Mon, 01 Jan 2024 12:00:00 GMT</pubDate></description>
            <pubDate> </pubDate><dc:date>2024-02-01T12:00:00Z</dc:date>
        </item></channel></rss>`;

        expect(parseHtml(xml)?.items[0].pubDate).toEqual(
            new Date("2024-02-01T12:00:00Z"),
        );
    });

    it("leaves absent RSS metadata unset", () => {
        const feed = parseHtml(
            "<rss><channel><item><title>Entry</title></item></channel></rss>",
        );

        expect(feed).not.toHaveProperty("updated");
        expect(feed).not.toHaveProperty("author");
        expect(feed?.items[0]).not.toHaveProperty("pubDate");
    });
});

describe("getFeed Atom link", () => {
    it("takes the first alternate link in either spelling", () => {
        // RFC 4287 spells this relation with HTTP.
        const xml = `<feed><link rel="http://www.iana.org/assignments/relation/alternate" href="a"/><link rel="alternate" href="b"/></feed>`;
        const feed = getFeed(parseDocument(xml, { xmlMode: true }).children);

        expect(feed?.link).toBe("a");
    });

    it("falls back to the first direct link", () => {
        const xml = `<feed><entry><link rel="alternate" href="b"/></entry><link rel="self" href="a"/><link rel="edit" href="c"/></feed>`;
        const feed = getFeed(parseDocument(xml, { xmlMode: true }).children);

        expect(feed?.link).toBe("a");
    });
});

describe("getFeed Atom author", () => {
    const contributor =
        "<contributor><name>Contributor</name><email>contributor@example.com</email></contributor>";
    const entry =
        "<entry><id>urn:example:entry</id><title>Entry</title><updated>2026-01-01T00:00:00Z</updated><author><name>Entry author</name><email>entry@example.com</email></author></entry>";

    it.each([
        ["contributor", contributor],
        ["entry author", entry],
    ])("does not use an earlier %s as the feed author", (_name, contents) => {
        const feed = parseAtom(
            `${contents}<author><name>Feed author</name><email> feed@example.com </email></author>`,
        );

        expect(feed?.author).toBe("feed@example.com");
    });

    it.each([
        ["contributor", contributor],
        ["entry author", entry],
    ])(
        "does not borrow %s email when the feed author has none",
        (_name, contents) => {
            const feed = parseAtom(
                `${contents}<author><name>Feed author</name></author>`,
            );

            expect(feed).not.toHaveProperty("author");
        },
    );

    it("does not promote an entry author when the feed has no author", () => {
        expect(parseAtom(entry)).not.toHaveProperty("author");
    });

    it("takes the first non-empty email among direct feed authors", () => {
        const feed = parseAtom(
            "<author><name>No email</name></author><author><name>Empty</name><email> </email></author><author><name>First</name><email>first@example.com</email></author><author><name>Second</name><email>second@example.com</email></author>",
        );

        expect(feed?.author).toBe("first@example.com");
    });

    it("keeps an embedded feed's author on that feed", () => {
        const xml =
            '<related xmlns="urn:example"><feed xmlns="http://www.w3.org/2005/Atom"><author><email>other@example.com</email></author></feed></related>';

        expect(parseAtom(xml)).not.toHaveProperty("author");
    });

    it("finds a direct feed author after a self-closing tag in HTML mode", () => {
        const author =
            "<author><name>Feed author</name><email>feed@example.com</email></author>";

        expect(
            parseHtml(`<feed><category term="x"/>${author}${entry}</feed>`)
                ?.author,
        ).toBe("feed@example.com");
        expect(
            parseHtml(`<feed><category term="x"/>${entry}${author}</feed>`)
                ?.author,
        ).toBe("feed@example.com");

        // An entry's author stays the entry's, however deep it is.
        expect(
            parseHtml(
                `<feed><category term="x"/><entry><category term="y"/>${author}</entry></feed>`,
            ),
        ).not.toHaveProperty("author");
        // An author inside an author is not the feed's.
        expect(
            parseHtml(
                `<feed><author><name>No email</name>${author}</author></feed>`,
            ),
        ).not.toHaveProperty("author");

        // A direct author still comes before one inside another element.
        const wrapped = `<feed><wrapper><author><email>wrapped@example.com</email></author></wrapper>${author}</feed>`;

        expect(parseHtml(wrapped)?.author).toBe("feed@example.com");
        expect(
            getFeed(parseDocument(wrapped, { xmlMode: true }).children)?.author,
        ).toBe("feed@example.com");
    });

    it("finds an author's email after a self-closing tag in HTML mode", () => {
        const author =
            "<author><name>A</name><uri/><email>a@b</email></author>";

        expect(parseHtml(`<feed>${author}</feed>`)?.author).toBe("a@b");
        expect(
            parseHtml(`<feed><category term="x"/>${author}</feed>`)?.author,
        ).toBe("a@b");
        // The search does not cross into an author inside the author.
        expect(
            parseHtml(
                "<feed><author><name>A</name><uri/><author><email>n@x</email></author></author></feed>",
            ),
        ).not.toHaveProperty("author");
        // Nor does the email's text.
        expect(
            parseHtml(
                "<feed><author><name>A</name><uri/><email/>a@b<author><email>n@x</email></author></author></feed>",
            )?.author,
        ).toBe("a@b");
        // The first email in document order wins.
        expect(
            parseHtml(
                "<feed><author><name>A</name><uri/><email>first@x</email><email>second@x</email></author></feed>",
            )?.author,
        ).toBe("first@x");
    });
});

describe("getFeed Atom pubDate", () => {
    it("prefers published to the later entry update", () => {
        const xml =
            "<feed><updated>2024-06-10T12:00:00Z</updated><entry><updated>2024-06-09T12:00:00Z</updated><published>2024-01-02T03:04:05Z</published></entry><entry><published> </published><updated>2024-06-08T12:00:00Z</updated></entry><entry><content><published>2024-01-02T03:04:05Z</published></content></entry></feed>";
        const feed = getFeed(parseDocument(xml, { xmlMode: true }).children);

        expect(feed?.items.map((item) => item.pubDate)).toEqual([
            new Date("2024-01-02T03:04:05Z"),
            // An empty published date falls back to the update.
            new Date("2024-06-08T12:00:00Z"),
            undefined,
        ]);
        // A published date in the content is not the entry's.
        expect(feed?.items[2]).not.toHaveProperty("pubDate");
        expect(feed?.updated).toEqual(new Date("2024-06-10T12:00:00Z"));
    });

    it("reads published when the entry has no updated element", () => {
        const xml =
            "<feed><entry><published>2024-01-02T03:04:05Z</published></entry></feed>";
        const feed = getFeed(parseDocument(xml, { xmlMode: true }).children);

        expect(feed?.items[0].pubDate).toEqual(
            new Date("2024-01-02T03:04:05Z"),
        );
    });
});

describe("getFeed media content", () => {
    it("preserves fractional rates and durations", () => {
        const xml = `<rss><channel><item><media:content bitrate="128.5" framerate="29.97" samplingrate="44.1" duration="185.25" fileSize="12345" channels="2" height="720" width="1280"/></item></channel></rss>`;

        const media = getFeed(parseDocument(xml, { xmlMode: true }).children)
            ?.items[0].media[0];
        assert.isDefined(media);

        // Entries, so that the property order is checked too.
        expect(Object.entries(media)).toEqual(
            Object.entries({
                medium: undefined,
                isDefault: false,
                fileSize: 12_345,
                bitrate: 128.5,
                framerate: 29.97,
                samplingrate: 44.1,
                channels: 2,
                duration: 185.25,
                height: 720,
                width: 1280,
            }),
        );
    });

    it("sets isDefault for the values true, in any case, and 1", () => {
        const xml = `<rss><channel><item>${["FALSE", "True", "0", "1"].map((value) => `<media:content isDefault="${value}"/>`).join("")}</item></channel></rss>`;
        const media = getFeed(parseDocument(xml, { xmlMode: true }).children)
            ?.items[0].media;

        expect(media?.map(({ isDefault }) => isDefault)).toStrictEqual([
            false,
            true,
            false,
            true,
        ]);
    });
});
