import React from 'react';

const isAcross = (node: React.ReactNode) =>
  React.isValidElement<{ className?: string }>(node) && !!node.props.className?.includes('column-span:all');

/**
 * The cards of the event page, each in a box of its own. On the board (two columns) the box carries
 * the gap under its card: as a margin, Safari took it over the column break and the second column
 * started 24 px lower. A row across the columns stays out of a box. Anywhere else the boxes don't
 * count for the layout ("contents"): they are there so a card keeps what is typed in it when the
 * window goes from one layout to the other.
 */
export const BoardCards: React.FC<{ board: boolean; children: React.ReactNode }> = ({ board, children }) => (
  <>
    {React.Children.map(children, (node) => {
      if (node == null || typeof node === 'boolean') return null;
      if (React.isValidElement<{ children?: React.ReactNode }>(node) && node.type === React.Fragment)
        return <BoardCards board={board}>{node.props.children}</BoardCards>;
      if (isAcross(node)) return node;
      return (
        <div data-board-card className={board ? 'flex flex-col gap-6 empty:hidden @min-[880px]:break-inside-avoid @min-[880px]:pb-6' : 'contents'}>
          {node}
        </div>
      );
    })}
  </>
);
