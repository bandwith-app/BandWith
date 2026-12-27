import React from 'react';

/**
 * A search with no match, as the shared NoMatch of ui/EmptyState does it: "no match" is only said of a list that was
 * read (`read`), else `unread` stands there; its place is there from the start, so a screen reader says what changes.
 * Here only until the shared one is: then this file goes, and StageRegia imports that.
 */
export const NoMatch: React.FC<{ read: boolean; when: boolean; unread?: React.ReactNode; children: React.ReactNode }> = ({ read, when, unread, children }) => (
  <>
    <div role="status" data-no-match="" className="empty:sr-only">
      {when && read ? children : null}
    </div>
    {when && !read ? unread : null}
  </>
);
