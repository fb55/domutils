import renderHTML from "dom-serializer";
import { Document, Element, Text } from "domhandler";
import { parseDocument } from "htmlparser2";
import { describe, expect, it, vi } from "vitest";

import fixture from "./__fixtures__/fixture.js";
import {
    getInnerHTML,
    getOuterHTML,
    getText,
    innerText,
    textContent,
} from "./index.js";

vi.mock(import("dom-serializer"), { spy: true });

describe("stringify", () => {
    const deeplyNested = parseDocument(
        `${"<div>".repeat(20_000)}a<br><!-- b --><script>c</script>`,
    ).children;

    describe("getOuterHTML", () => {
        it("Correctly renders the outer HTML", () => {
            // oxlint-disable-next-line typescript/no-deprecated -- Exercise the legacy outer HTML API directly.
            expect(getOuterHTML(fixture[1])).toBe(
                '<tag1 id="asdf" class="class1"> <script>text</script> <!-- comment --> <tag2> text </tag2></tag1>',
            );
        });
    });

    describe("getInnerHTML", () => {
        it("Correctly renders the inner HTML", () => {
            const options = { xmlMode: false };
            vi.mocked(renderHTML).mockClear();

            // oxlint-disable-next-line typescript/no-deprecated -- Exercise the legacy inner HTML API directly.
            expect(getInnerHTML(fixture[1], options)).toBe(
                " <script>text</script> <!-- comment --> <tag2> text </tag2>",
            );
            expect(renderHTML).toHaveBeenCalledExactlyOnceWith(
                expect.any(Array),
                options,
            );
        });
    });

    describe("getText", () => {
        it("Handles deeply nested nodes", () => {
            // oxlint-disable-next-line typescript/no-deprecated -- Exercise the legacy text API directly.
            expect(getText(deeplyNested)).toBe("a\nc");
        });
    });

    describe("textContent", () => {
        it("Correctly renders the text content", () => {
            expect(textContent(fixture[1])).toBe(" text   text ");
            expect(textContent(deeplyNested)).toBe("ac");
        });

        it("Skips nodes appended while the text is read", () => {
            const text = new Text("");
            const bold = new Element("b", {}, [text]);
            const paragraph = new Element("p", {}, [bold, new Text("C")]);
            Object.defineProperty(text, "data", {
                get() {
                    bold.children.push(new Text("B"));
                    paragraph.children.push(new Text("D"));
                    return "A";
                },
            });

            expect(textContent(paragraph)).toBe("AC");
        });

        it("Joins the text of a wide child list", () => {
            const items = Array.from({ length: 1100 }, (_, index) => index);
            const document = parseDocument(
                `<p>before</p><div>${items.map((index) => `<b>${index}</b>`).join("")}</div>`,
            );

            expect(textContent(document)).toBe(`before${items.join("")}`);
            expect(textContent(document.children[1])).toBe(items.join(""));
        });

        it("Skips the content of a template element", () => {
            // The parse5 htmlparser2 adapter stores `<template>` content in a child document.
            const content = new Document([new Text("content")]);
            const template = new Element("template", {}, [
                content,
                new Text("child"),
            ]);
            content.parent = template;
            const div = new Element("div", {}, [
                template,
                new Document([new Text("nested")]),
            ]);

            expect(textContent(div)).toBe("childnested");
            expect(textContent(content)).toBe("content");
            expect(textContent([content])).toBe("content");
        });
    });

    describe("innerText", () => {
        it("extracts document text while ignoring scripts, styles, comments, and template content", () => {
            const document = parseDocument(
                "before<br>after<!--ignored--><script>script</script><style>style</style>",
            );

            expect(innerText(document)).toBe("beforeafter");
            expect(innerText([document])).toBe(innerText(document.children));
            expect(innerText(parseDocument(""))).toBe("");

            // The parse5 htmlparser2 adapter stores `<template>` content in a child document.
            const template = new Element("template", {}, [
                new Document([new Text("secret")]),
            ]);
            const div = new Element("div", {}, [
                new Text("hello"),
                template,
                new Document([new Text("world")]),
            ]);

            expect(innerText(new Document([div]))).toBe("helloworld");
            expect(innerText(div)).toBe("helloworld");
            expect(innerText(template)).toBe("");
            expect(innerText(deeplyNested)).toBe("a");
        });
    });
});
