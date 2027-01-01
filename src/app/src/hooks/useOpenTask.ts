import { useNavigate } from "react-router-dom";

/** Opens the edit screen of a task, with the page transition where the browser supports it. */
export function useOpenTask() {
  const navigate = useNavigate();

  return (taskId: string) => {
    const open = () => navigate(`/edit/${taskId}`);
    if (document.startViewTransition) document.startViewTransition(open);
    else open();
  };
}
