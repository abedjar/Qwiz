type: mcq
points: 1
category: HTML & CSS
Which HTML element is the most appropriate container for a page's main navigation links?
- [ ] `<div id="nav">`
- [x] `<nav>`
- [ ] `<menu>`
- [ ] `<section>`
---
type: mcq
variation: true
points: 1
Which element should wrap the primary site navigation so assistive technology can find it?
- [x] `<nav>`
- [ ] `<aside>`
- [ ] `<span class="nav">`
- [ ] `<footer>`
---
type: mcq
points: 2
category: HTML & CSS
tags: specificity
Which of these CSS selectors has the highest specificity?
- [ ] `p`
- [ ] `.note`
- [x] `#menu`
- [ ] `div p`
---
type: mcq
variation: true
points: 2
Which selector is the most specific?
- [ ] `ul li`
- [ ] `.item`
- [ ] `li.item`
- [x] `#list li`
---
type: tf
points: 1
category: HTML & CSS
`display: none` removes an element from the layout, while `visibility: hidden` keeps the space it occupied.
Answer: true
---
type: tf
variation: true
points: 1
`visibility: hidden` removes an element from the layout so that other content moves up to fill its space.
Answer: false
---
type: fill_blank
points: 1
category: HTML & CSS
In the CSS box model, the space between an element's content and its border is called ____.
Answer: padding
---
type: mcq_multi
points: 2
category: JavaScript
tags: types
Which of the following values are falsy in JavaScript?
- [x] `0`
- [ ] `"0"`
- [x] `null`
- [ ] `[]`
- [x] `NaN`
---
type: mcq_multi
variation: true
points: 2
Select all falsy values.
- [x] `''` (the empty string)
- [ ] `{}`
- [x] `undefined`
- [ ] `'false'`
---
type: mcq
points: 2
category: JavaScript
tags: types
What does the following code print?

```js
console.log(typeof null);
```
- [x] `"object"`
- [ ] `"null"`
- [ ] `"undefined"`
- [ ] `"number"`
---
type: mcq
variation: true
points: 2
What does the following code print?

```js
console.log(typeof []);
```
- [ ] `"array"`
- [x] `"object"`
- [ ] `"list"`
- [ ] `"undefined"`
---
type: mcq
points: 3
category: JavaScript
tags: closures
What does this program print?

```js
const fns = [];
for (var i = 0; i < 3; i++) {
  fns.push(() => i);
}
console.log(fns.map(f => f()));
```
- [ ] `[0, 1, 2]`
- [x] `[3, 3, 3]`
- [ ] `[2, 2, 2]`
- [ ] `[undefined, undefined, undefined]`
---
type: mcq
variation: true
points: 3
What does this program print?

```js
const fns = [];
for (let i = 0; i < 3; i++) {
  fns.push(() => i);
}
console.log(fns.map(f => f()));
```
- [x] `[0, 1, 2]`
- [ ] `[3, 3, 3]`
- [ ] `[2, 2, 2]`
- [ ] `[0, 0, 0]`
---
type: fill_blank
points: 1
category: JavaScript
The array method ____ returns a new array containing only the elements for which a callback returns true.
Answer: filter
---
type: essay
points: 8
category: JavaScript
Explain the difference between `==` and `===` in JavaScript and give two examples where they produce different results.
Answer: `===` compares value and type without conversion, while `==` converts operands to a common type first. For example `0 == '0'` is true but `0 === '0'` is false, and `null == undefined` is true but `null === undefined` is false.
---
type: mcq
points: 1
category: HTTP & Networking
Which HTTP status code means that the requested resource was not found?
- [ ] 200
- [ ] 301
- [x] 404
- [ ] 500
---
type: mcq
variation: true
points: 1
A server fails with an unexpected internal error. Which status code should it return?
- [ ] 404
- [ ] 403
- [x] 500
- [ ] 302
---
type: tf
points: 1
category: HTTP & Networking
HTTP is a stateless protocol: the server does not remember earlier requests unless cookies or sessions are used.
Answer: true
---
type: tf
variation: true
points: 1
HTTP is a stateful protocol by design, so servers automatically remember each client between requests.
Answer: false
---
type: mcq_multi
points: 2
category: HTTP & Networking
Which HTTP methods are considered safe (they should not change server state)?
- [x] GET
- [x] HEAD
- [x] OPTIONS
- [ ] POST
- [ ] DELETE
---
type: essay
points: 8
category: HTTP & Networking
Describe what happens between typing `https://example.com/` into a browser and seeing the page. Mention DNS, the transport and TLS handshakes, and the HTTP request and response.
Answer: The browser resolves the hostname to an IP address with DNS, opens a TCP connection to the server, completes a TLS handshake to agree on keys and authenticate the server, sends an HTTP GET request, receives the response with headers and HTML, then parses it and fetches any further resources (CSS, JS, images) before rendering the page.
