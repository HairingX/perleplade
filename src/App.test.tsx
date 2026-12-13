import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { boards } from './boards';
import { allDesigns, deleteDesign } from './store';

beforeEach(async () => {
  for (const d of await allDesigns()) await deleteDesign(d.id);
  location.hash = '/';
});

describe('the app', () => {
  it('starts a blank design on any pegboard', async () => {
    render(<App />);
    await userEvent.click(await screen.findByRole('button', { name: 'Ny plade' }));
    const group = await screen.findByRole('group', { name: 'Perleplader' });
    expect(within(group).getAllByRole('button')).toHaveLength(boards.length);
    await userEvent.click(within(group).getByRole('button', { name: /Stort hjerte/ }));
    expect(screen.queryByLabelText('Plader i bredden')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Begynd' }));
    expect(await screen.findByLabelText('Navn')).toHaveValue('Stort hjerte');
    expect(await allDesigns()).toMatchObject([{ board: { sku: '233', nx: 1, ny: 1 } }]);
  });

  it('joins several large boards', async () => {
    location.hash = '/ny';
    render(<App />);
    await userEvent.selectOptions(await screen.findByLabelText('Plader i bredden'), '3');
    await userEvent.selectOptions(screen.getByLabelText('i højden'), '2');
    await userEvent.click(screen.getByRole('button', { name: 'Begynd' }));
    await screen.findByLabelText('Navn');
    expect((await allDesigns())[0]?.beads).toHaveLength(6 * 841);
  });

  it('opens the Santa pattern, changes a colour everywhere, undoes it and deletes it', async () => {
    render(<App />);
    await userEvent.click(await screen.findByRole('button', { name: /Julemand/ }));
    await userEvent.click(await screen.findByRole('button', { name: /05 ?Rød ?534/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Mørkere: Mørkerød' }));
    expect(screen.getByRole('button', { name: /22 ?Mørkerød ?534/ })).toBeInTheDocument();
    await vi.waitFor(async () => {
      expect((await allDesigns())[0]?.beads.filter((b) => b === '22')).toHaveLength(534);
    });
    await userEvent.click(screen.getByRole('button', { name: 'Fortryd' }));
    expect(screen.getByRole('button', { name: /05 ?Rød ?534/ })).toBeInTheDocument();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    await userEvent.click(screen.getByRole('button', { name: 'Slet pladen' }));
    expect(await screen.findByRole('heading', { name: 'Færdige mønstre' })).toBeInTheDocument();
    expect(await allDesigns()).toEqual([]);
  });
});
