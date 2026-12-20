import {
  type Node,
  type NodeProps,
  Position,
  useReactFlow,
  useStore,
} from "@xyflow/react";
import { Settings } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { BaseNode } from "~/components/base-node";
import { LabeledHandle } from "~/components/labeled-handle";
import { useSettings } from "~/components/settings/settings_context";

export type SumNode = Node<{
  value: number;
  rtmp: number;
  rtsp: number;
  rtp: string;
  http: string;
  item: any;
}>;

export function ZLMNode({ id, data }: NodeProps<SumNode>) {
  const { updateNodeData, getHandleConnections } = useReactFlow();
  const { x, y } = useStore((state) => ({
    x: getHandleValue(
      getHandleConnections({ nodeId: id, id: "x", type: "target" }),
      state.nodeLookup,
    ),
    y: getHandleValue(
      getHandleConnections({ nodeId: id, id: "y", type: "target" }),
      state.nodeLookup,
    ),
    z: getHandleValue(
      getHandleConnections({ nodeId: id, id: "z", type: "target" }),
      state.nodeLookup,
    ),
  }));

  useEffect(() => {
    updateNodeData(id, { value: x + y });
  }, [x, y, id, updateNodeData]);

  const { openSettings } = useSettings();

  return (
    <BaseNode className="w-52">
      <div className="absolute top-1 left-1">
        <div className="relative">
          <div
            className={`absolute w-2 h-2 rounded-full ${
              data.item?.status ? "bg-green-500" : "bg-red-500"
            } animate-ping`}
          ></div>
          <div
            className={`w-2 h-2 rounded-full ${
              data.item?.status ? "bg-green-500" : "bg-red-500"
            }`}
          ></div>
        </div>
      </div>
      <div className="absolute top-1 right-1">
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              openSettings("stream");
            }}
            className="bg-black/50 backdrop-blur-sm text-white p-0.5 rounded-full hover:bg-black/70 transition-colors cursor-pointer"
          >
            <Settings className="w-5 h-5" />
          </button>
        </div>
      </div>
      <a className="nodrag nopan block py-4 text-center text-sm font-semibold hover:text-blue-600 hover:underline" href="https://github.com/gowvp/go-zlmediakit" target="_blank" rel="noreferrer">Go-ZLMediaKit</a>

      <footer className="bg-gray-100 -mx-5 -mb-5">
        <LabeledHandle
          title={`rtmp ${data.rtmp}`}
          id="x"
          type="target"
          position={Position.Left}
        />
        <LabeledHandle
          title={`rtsp ${data.rtsp}`}
          id="y"
          type="target"
          position={Position.Left}
        />

        <LabeledHandle
          title={`RTP ${data.rtp}`}
          id="z"
          type="target"
          position={Position.Left}
        />

        <LabeledHandle
          title={`HTTP ${data.http}`}
          type="source"
          position={Position.Left}
        />

        {/* <LabeledHandle title="out" type="source" position={Position.Right} /> */}
      </footer>
    </BaseNode>
  );
}

function getHandleValue(
  connections: Array<{ source: string }>,
  lookup: Map<string, Node<any>>,
) {
  return connections.reduce((acc, { source }) => {
    const node = lookup.get(source)!;
    const value = node.data.value;

    return typeof value === "number" ? acc + value : acc;
  }, 0);
}
