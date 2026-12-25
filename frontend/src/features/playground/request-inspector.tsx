import { useState, type ReactNode } from "react";
import { CodeBlock } from "@/components/code-block";
import { SidePanel } from "@/components/side-panel";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { messageHead, readableBody } from "@/features/playground/http-message";
import { RequestSummary } from "@/features/playground/request-summary";
import { requestName } from "@/features/simulation/outcomes";
import type { SimulatedRequest, SimulationRun } from "@/lib/api/types";

interface RequestInspectorProps {
  request: SimulatedRequest;
  run: SimulationRun;
  onClose: () => void;
}

/** Everything that is known about one request: what it did, what was sent and what came back. */
export function RequestInspector({ request, run, onClose }: RequestInspectorProps) {
  // Stays the same from one request to the next, so their messages can be compared.
  const [tab, setTab] = useState("summary");
  return (
    <SidePanel key={request.sequence} title={requestName(request, run)} onClose={onClose}>
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="max-[22rem]:gap-3">
          <TabsTrigger value="summary">Summary</TabsTrigger>
          <TabsTrigger value="request">Request</TabsTrigger>
          <TabsTrigger value="response">Response</TabsTrigger>
        </TabsList>
        <TabsContent value="summary" className="mt-8">
          <RequestSummary request={request} />
        </TabsContent>
        <TabsContent value="request" className="mt-8">
          <SentMessage message={request.request} />
        </TabsContent>
        <TabsContent value="response" className="mt-8">
          <ReceivedMessage message={request.response} />
        </TabsContent>
      </Tabs>
    </SidePanel>
  );
}

function SentMessage({ message: { method, path, headers, body } }: { message: SimulatedRequest["request"] }) {
  return (
    <div className="grid gap-5">
      <CodeBlock label="Request" language="http" code={messageHead(`${method} ${path}`, headers)} />
      {body === null ? (
        <Note>This request has no body.</Note>
      ) : (
        <CodeBlock label="Request body" language="json" code={readableBody(body)} />
      )}
    </div>
  );
}

function ReceivedMessage({ message }: { message: SimulatedRequest["response"] }) {
  if (!message) {
    return <Note>No answer was received.</Note>;
  }
  const { status, headers, body } = message;
  return (
    <div className="grid gap-5">
      <CodeBlock label="Response" language="http" code={messageHead(`HTTP ${status}`, headers)} />
      {body === null ? (
        <Note>This response has no body.</Note>
      ) : (
        <CodeBlock label="Response body" language="json" code={readableBody(body)} />
      )}
    </div>
  );
}

function Note({ children }: { children: ReactNode }) {
  return <p className="text-label text-muted-foreground">{children}</p>;
}
