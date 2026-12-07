type: mcq
points: 2
category: Complexity
tags: big-o
What is the time complexity of the following loop?

```java
for (int i = 1; i < n; i *= 2) {
    work();
}
```
- [ ] $O(n)$
- [x] $O(\log n)$
- [ ] $O(n^2)$
- [ ] $O(\sqrt n)$
---
type: mcq
variation: true
points: 2
What is the time complexity of the following loop?

```java
for (int i = 1; i < n; i *= 3) {
    work();
}
```
- [ ] $O(n)$
- [ ] $O(3^n)$
- [x] $O(\log n)$
- [ ] $O(1)$
---
type: mcq
points: 2
category: Complexity
Which function grows fastest as $n \to \infty$?
- [ ] $n^3$
- [ ] $n \log n$
- [x] $2^n$
- [ ] $n^2$
---
type: mcq
variation: true
points: 2
Which of these functions grows slowest as $n \to \infty$?
- [x] $\log n$
- [ ] $\sqrt n$
- [ ] $n$
- [ ] $n \log n$
---
type: tf
points: 1
category: Complexity
The function $f(n) = 3n^2 + 5n$ is $O(n^2)$.
Answer: true
---
type: tf
variation: true
points: 1
The function $f(n) = n^2$ is $O(n)$.
Answer: false
---
type: fill_blank
points: 1
category: Complexity
A function that is both $O(g(n))$ and $\Omega(g(n))$ is said to be ____ of $g(n)$ (give the Greek letter's name).
Answer: Theta
---
type: mcq
points: 2
category: Arrays & Linked Lists
Inserting a new element at the beginning of an array-based list that holds $n$ elements takes:
- [ ] $O(1)$
- [ ] $O(\log n)$
- [x] $O(n)$
- [ ] $O(n^2)$
---
type: mcq
variation: true
points: 2
Removing the first element of an array-based list that holds $n$ elements, keeping the rest in order, takes:
- [ ] $O(1)$
- [x] $O(n)$
- [ ] $O(\log n)$
- [ ] $O(n \log n)$
---
type: mcq
points: 2
category: Arrays & Linked Lists
Given a reference to a node in a singly linked list, how long does it take to insert a new node right after it?
- [x] $O(1)$
- [ ] $O(n)$
- [ ] $O(\log n)$
- [ ] $O(n^2)$
---
type: essay
points: 8
category: Arrays & Linked Lists
Compare an array-based list with a singly linked list. Discuss access by index, insertion in the middle, and memory use.
Answer: An array gives $O(1)$ access by index but $O(n)$ insertion in the middle because elements must shift; it stores elements compactly. A singly linked list needs $O(n)$ to reach the i-th element but inserts in $O(1)$ once the position is known, at the cost of one extra pointer per element.
---
type: mcq
points: 1
category: Stacks & Queues
Which data structure is the natural choice for evaluating a postfix expression?
- [x] Stack
- [ ] Queue
- [ ] Heap
- [ ] Hash table
---
type: mcq
variation: true
points: 1
Matching nested parentheses in a string is most naturally done with a:
- [ ] queue
- [x] stack
- [ ] binary search tree
- [ ] priority queue
---
type: mcq
points: 2
category: Stacks & Queues
tags: circular-queue
A circular array queue has capacity 8, `front = 6` and `size = 3`. At which index is the next element enqueued?
- [x] 1
- [ ] 0
- [ ] 9
- [ ] 3
---
type: mcq
variation: true
points: 2
A circular array queue has capacity 10, `front = 8` and `size = 4`. At which index is the next element enqueued?
- [ ] 12
- [ ] 0
- [x] 2
- [ ] 4
---
type: tf
points: 1
category: Stacks & Queues
A stack removes elements in first-in, first-out order.
Answer: false
---
type: tf
variation: true
points: 1
A queue removes elements in first-in, first-out order.
Answer: true
---
type: mcq_multi
points: 3
category: Stacks & Queues
Which operations take $O(1)$ time on a stack implemented with a singly linked list (pushing at the head)?
- [x] push
- [x] pop
- [x] peek
- [ ] search for a given value
