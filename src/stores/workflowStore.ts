import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface WorkflowNode {
  id: string;
  type: "trigger" | "ai" | "condition" | "action" | "end";
  label: string;
  config: Record<string, unknown>;
  position: { x: number; y: number };
}

export interface WorkflowEdge {
  id: string;
  source: string;
  target: string;
  label?: string;
}

export interface Workflow {
  id: string;
  name: string;
  description: string;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  createdAt: number;
  updatedAt: number;
  active: boolean;
}

interface WorkflowState {
  workflows: Workflow[];

  // Actions
  createWorkflow: (name: string, description: string) => string;
  updateWorkflow: (id: string, updates: Partial<Workflow>) => void;
  deleteWorkflow: (id: string) => void;
  addNode: (workflowId: string, node: Omit<WorkflowNode, "id">) => void;
  removeNode: (workflowId: string, nodeId: string) => void;
  addEdge: (workflowId: string, edge: Omit<WorkflowEdge, "id">) => void;
  toggleWorkflow: (id: string) => void;
}

export const useWorkflowStore = create<WorkflowState>()(
  persist(
    (set, _get) => ({
      workflows: [],

      createWorkflow: (name, description) => {
        const id = `wf-${Date.now()}`;
        const workflow: Workflow = {
          id,
          name,
          description,
          nodes: [
            {
              id: "start",
              type: "trigger",
              label: "开始",
              config: {},
              position: { x: 100, y: 100 },
            },
          ],
          edges: [],
          createdAt: Date.now(),
          updatedAt: Date.now(),
          active: false,
        };
        set((state) => ({ workflows: [...state.workflows, workflow] }));
        return id;
      },

      updateWorkflow: (id, updates) =>
        set((state) => ({
          workflows: state.workflows.map((w) =>
            w.id === id ? { ...w, ...updates, updatedAt: Date.now() } : w
          ),
        })),

      deleteWorkflow: (id) =>
        set((state) => ({
          workflows: state.workflows.filter((w) => w.id !== id),
        })),

      addNode: (workflowId, node) => {
        const newNode: WorkflowNode = {
          ...node,
          id: `node-${Date.now()}`,
        };
        set((state) => ({
          workflows: state.workflows.map((w) =>
            w.id === workflowId
              ? { ...w, nodes: [...w.nodes, newNode] }
              : w
          ),
        }));
      },

      removeNode: (workflowId, nodeId) =>
        set((state) => ({
          workflows: state.workflows.map((w) =>
            w.id === workflowId
              ? {
                  ...w,
                  nodes: w.nodes.filter((n) => n.id !== nodeId),
                  edges: w.edges.filter(
                    (e) => e.source !== nodeId && e.target !== nodeId
                  ),
                }
              : w
          ),
        })),

      addEdge: (workflowId, edge) => {
        const newEdge: WorkflowEdge = {
          ...edge,
          id: `edge-${Date.now()}`,
        };
        set((state) => ({
          workflows: state.workflows.map((w) =>
            w.id === workflowId
              ? { ...w, edges: [...w.edges, newEdge] }
              : w
          ),
        }));
      },

      toggleWorkflow: (id) =>
        set((state) => ({
          workflows: state.workflows.map((w) =>
            w.id === id ? { ...w, active: !w.active } : w
          ),
        })),
    }),
    {
      name: "janet-workflows",
    }
  )
);
