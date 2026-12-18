import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import App from '@/App';

describe('UI Integration Tests', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    window.history.pushState({}, '', '/');
  });

  it('renders Sharnbasva University SSCD Quiz Portal home page', () => {
    render(<App />);
    expect(screen.getAllByText(/Sharnbasva University/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/SSCD Quiz Portal/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/Enter Student Portal/i)).toBeInTheDocument();
  });

  it('allows teacher login into dashboard and displays KPIs', async () => {
    window.history.pushState({}, '', '/login');
    render(<App />);

    const submitBtn = screen.getByRole('button', { name: /Sign In as Teacher/i });
    fireEvent.click(submitBtn);

    expect(await screen.findByText(/Examination Control Dashboard/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Active Students/i).length).toBeGreaterThan(0);
  });

  it('allows verified student to enter Student Portal and see assigned quizzes', async () => {
    window.history.pushState({}, '', '/student');
    render(<App />);

    const accessBtn = screen.getByRole('button', { name: /Access Student Dashboard/i });
    await waitFor(() => expect(accessBtn).not.toBeDisabled());
    fireEvent.click(accessBtn);

    expect(await screen.findByText(/My Quiz History & Released Score Cards/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Aarav Kulkarni/i).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /Result PDF/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Certificate/i })).toBeInTheDocument();
  });
});
