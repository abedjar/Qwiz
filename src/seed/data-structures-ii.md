type: mcq
points: 2
category: Hashing
tags: load-factor
What is the load factor $\lambda$ of a hash table that stores $n$ keys in $m$ slots?
- [ ] $m / n$
- [x] $n / m$
- [ ] $n \cdot m$
- [ ] $\log m$
---
type: mcq
variation: true
points: 2
A table with $m$ slots currently holds $n$ keys. What is its load factor?
- [x] $n / m$
- [ ] $n \cdot m$
- [ ] $m / n$
- [ ] $n^2$
---
type: mcq
variation: true
points: 2
A hash table with $m = 100$ slots stores $n = 60$ keys. Its load factor is:
- [ ] $1.67$
- [x] $0.6$
- [ ] $6000$
- [ ] $40$
---
type: mcq_multi
points: 3
category: Hashing
tags: collisions
Which of the following are open-addressing collision strategies?
- [x] Linear probing
- [x] Quadratic probing
- [x] Double hashing
- [ ] Separate chaining
---
type: mcq_multi
variation: true
points: 3
Select all techniques that store every key inside the table array itself.
- [ ] Separate chaining
- [x] Double hashing
- [x] Linear probing
- [ ] A linked list per bucket
- [x] Quadratic probing
---
type: tf
points: 1
category: Hashing
tags: collisions
Linear probing can suffer from primary clustering.
Answer: true
---
type: tf
variation: true
points: 1
Primary clustering is a drawback of double hashing.
Answer: false
---
type: fill_blank
points: 2
category: Hashing
In linear probing with table size $m$, if slot $h(k)$ is occupied the next slot examined is $(h(k) + 1) \bmod ____$.
Answer: m
---
type: essay
points: 8
category: Hashing
Explain why a good hash function and a prime table size tend to reduce collisions. Give one example of a poor hash function and say why it is poor.
Answer: A good hash function spreads keys uniformly, so no slot is favoured. A prime table size avoids patterns in the keys (for example, all keys being multiples of a common factor) mapping onto only a few slots. A poor example is `h(k) = k mod 10` on keys that all end in 0, which sends every key to slot 0.
---
type: mcq
points: 2
category: Trees
tags: bst
What is the worst-case height of a binary search tree with $n$ nodes when no balancing is performed?
- [ ] $O(\log n)$
- [x] $O(n)$
- [ ] $O(n \log n)$
- [ ] $O(1)$
---
type: mcq
variation: true
points: 2
Inserting the keys $1, 2, 3, \dots, n$ in order into an empty, unbalanced BST produces a tree whose height is:
- [ ] $\Theta(\log n)$
- [ ] $\Theta(\sqrt n)$
- [x] $\Theta(n)$
- [ ] $\Theta(1)$
---
type: mcq
points: 2
category: Trees
tags: traversal
Which traversal of a binary search tree visits the keys in ascending order?
- [ ] Preorder
- [x] Inorder
- [ ] Postorder
- [ ] Level order
---
type: mcq
variation: true
points: 2
To print all keys of a BST in sorted order you should use a(n):
- [x] Inorder traversal
- [ ] Postorder traversal
- [ ] Preorder traversal
- [ ] Breadth-first traversal
---
type: mcq
points: 3
category: Trees
tags: avl
What is the AVL balance condition?
- [x] For every node, the heights of its left and right subtrees differ by at most 1
- [ ] Every node has either zero or two children
- [ ] All leaves are at the same depth
- [ ] The left subtree has no more nodes than the right subtree
---
type: mcq
variation: true
points: 3
A binary search tree is an AVL tree exactly when:
- [ ] it is a complete binary tree
- [x] every node's subtree heights differ by no more than 1
- [ ] its root is the median key
- [ ] it has no node with only one child
---
type: fill_blank
points: 2
category: Trees
tags: avl
When a node becomes unbalanced because of an insertion into the left subtree of its left child, a single ____ rotation restores balance.
Answer: right
---
type: tf
points: 1
category: Trees
tags: avl
Every AVL tree is also a binary search tree.
Answer: true
---
type: tf
variation: true
points: 1
Every binary search tree is also an AVL tree.
Answer: false
---
type: essay
points: 10
category: Trees
tags: avl
The method below performs a right rotation. Explain what it does to the tree, and state the heights it may change.

```java
Node rotateRight(Node y) {
    Node x = y.left;
    y.left = x.right;
    x.right = y;
    return x;
}
```
Answer: The left child `x` of `y` becomes the new subtree root; `x`'s old right subtree becomes `y`'s left subtree, and `y` becomes `x`'s right child. The BST ordering is preserved. The heights of `y` and `x` must be recomputed (in that order), and the subtree root's height may drop by one.
---
type: mcq
points: 2
category: Heaps
tags: array-heap
In a binary min-heap stored in an array with the root at index 0, the parent of the node at index $i > 0$ is at index:
- [x] $\lfloor (i - 1) / 2 \rfloor$
- [ ] $2i + 1$
- [ ] $\lfloor i / 2 \rfloor$
- [ ] $i - 1$
---
type: mcq
variation: true
points: 2
In a binary heap stored in an array with the root at index 1, the parent of the node at index $i > 1$ is at index:
- [ ] $\lfloor (i - 1) / 2 \rfloor$
- [ ] $2i$
- [x] $\lfloor i / 2 \rfloor$
- [ ] $i + 1$
---
type: mcq
points: 2
category: Heaps
tags: complexity
What is the running time of building a binary heap from $n$ unsorted keys with the bottom-up (heapify) method?
- [x] $O(n)$
- [ ] $O(n \log n)$
- [ ] $O(\log n)$
- [ ] $O(n^2)$
---
type: mcq
variation: true
points: 2
Floyd's bottom-up heap construction on $n$ elements runs in:
- [ ] $O(n \log n)$
- [x] $O(n)$
- [ ] $O(n^2)$
- [ ] $O(\log^2 n)$
---
type: fill_blank
points: 1
category: Heaps
The smallest key of a min-heap is always stored at the ____.
Answer: root
---
type: mcq
points: 1
category: Searching
Binary search on an array requires that the array be:
- [ ] stored in a linked structure
- [x] sorted
- [ ] free of duplicate keys
- [ ] of power-of-two length
---
type: essay
points: 6
category: Searching
Compare binary search on a sorted array with hash-table lookup. Give the average-case running time of each and one situation where you would prefer binary search.
Answer: Binary search takes $O(\log n)$ comparisons; a hash table lookup takes $O(1)$ on average. Binary search is preferable when keys must be traversed in order, when range queries are needed, or when memory is tight and no extra table can be built.
