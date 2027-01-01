import test from "node:test";
import assert from "node:assert/strict";
import {videoSource} from "../js/liya-video-source.mjs";
test("Video provider parsing: approved embeds, direct media and safe external fallback",()=>{
 assert.deepEqual(videoSource("https://www.youtube.com/watch?v=abcdefghijk"),{kind:"iframe",src:"https://www.youtube-nocookie.com/embed/abcdefghijk"});
 assert.equal(videoSource("https://youtu.be/abcdefghijk?t=60").kind,"iframe");
 assert.equal(videoSource("https://vimeo.com/123456").src,"https://player.vimeo.com/video/123456");
 assert.equal(videoSource("https://drive.google.com/file/d/abcDEF_123/view").src,"https://drive.google.com/file/d/abcDEF_123/preview");
 assert.equal(videoSource("https://www.loom.com/share/a12").src,"https://www.loom.com/embed/a12");
 assert.equal(videoSource("https://example.org/clip.mp4").kind,"video");
 assert.equal(videoSource("https://youtube.com.evil.test/watch?v=abcdefghijk").kind,"external");
 assert.equal(videoSource("javascript:alert(1)"),null);
 assert.equal(videoSource("http://example.com"),null);
 assert.equal(videoSource("https://user:pass@youtube.com/watch?v=abcdefghijk"),null);
});
