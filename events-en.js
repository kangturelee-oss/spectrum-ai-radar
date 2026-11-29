'use strict';

const englishCases = {
  'transformers-v5': {
    title:'Transformers v5 narrows backend support',
    summary:'Hugging Face announced in its first v5 release candidate that Transformers would sunset TensorFlow and Flax support and focus maintenance on PyTorch models.',
    principle:'A model can have implementations in several frameworks. Even with the same weights and tokenizer, a project may load it through a class tied to a specific framework. The loading path determines who is affected by an upgrade.',
    steps:[
      'Record your Transformers version, model name, and a fixed test input in the current environment.',
      'Search project dependencies and imports for TFAutoModel, other TensorFlow model classes, and Flax classes. List the affected calls.',
      'Test the target backend in a separate environment. Compare output and latency for the same inputs before planning migration.'
    ],
    impacts:{
      tf:['优先提醒','Your project uses TensorFlow and Transformers 4.x, and you are considering a major upgrade. Existing model-loading code may need changes.','Inventory your TensorFlow model classes, capture a baseline, then plan migration tests.'],
      pt:['收入简报','Your learning environment already uses PyTorch. This backend change has limited impact on your current exercises.','Continue your exercises. When following older tutorials, check which backend their model classes use.'],
      ops:['按需了解','You serve models primarily with vLLM. Impact depends on whether conversion, tokenization, or preprocessing depends on Transformers separately.','Check dependency locks and startup scripts, starting with custom models.']
    }
  },
  'torch-29': {
    title:'PyTorch 2.9 adds control over graph breaks',
    summary:'PyTorch 2.9 lets developers configure whether a graph break in a given scope raises an error or allows execution to continue.',
    principle:'A compiler groups operations into graphs that it can optimize together. Python code it cannot capture can interrupt a graph and fall back to eager execution. Turning unexpected breaks into errors makes performance problems easier to locate.',
    steps:[
      'Choose a working torch.compile example. Record the PyTorch version and inputs.',
      'Follow the official example to configure error_on_graph_break in the target scope. Record where the first break occurs.',
      'Compare outputs and timing before and after the change using the same inputs and warm-up count.'
    ],
    impacts:{
      tf:['跨领域发现','You mainly use TensorFlow. This is a useful example of how another framework diagnoses compilation issues.','Read how graph breaks work and compare the approach with issues you have seen.'],
      pt:['建议试用','You are learning torch.compile. This option makes graph breaks easier to spot.','Try it with one small training step in a test environment.'],
      ops:['收入简报','If your inference service uses torch.compile, unexpected fallbacks may help explain latency variation.','Check whether compilation is enabled, then test on a benchmark replica.']
    }
  },
  'vllm-v1': {
    title:'vLLM V1 redesigns the inference engine',
    summary:'The vLLM team’s V1 Alpha announcement describes a new engine design, including scheduling, input preparation, and prefix caching. This case reflects that Alpha announcement.',
    principle:'When requests share a prompt prefix, the engine can reuse cached results from earlier computation. The actual benefit depends on prompt overlap, hardware, and workload.',
    steps:[
      'Fix the model, hardware, and request set, and record your engine and driver versions.',
      'Create one request batch with highly shared prefixes and another with little overlap.',
      'Compare time to first token, throughput, and peak GPU memory for both workloads.'
    ],
    impacts:{
      tf:['按需了解','You are upgrading a training framework. Inference engine architecture is an adjacent topic.','Read about prefix caching when it becomes relevant.'],
      pt:['跨领域发现','You focus on training. This update explains how a serving engine can avoid repeating computation.','Compare two prompts with a shared prefix to identify the part that can be reused.'],
      ops:['建议试用','You focus on vLLM latency and throughput. The new scheduling and caching design is worth measuring on your workload.','Record the current service baseline and compare configurations with the same requests.']
    }
  },
  'langgraph-v1': {
    title:'LangGraph updates how agents are created',
    summary:'LangGraph v1 deprecates create_react_agent. The official migration guide recommends LangChain’s create_agent and notes that most existing code remains compatible.',
    principle:'An agent factory brings together model calls, tools, and state. When migrating APIs, replay identical inputs and tool responses to identify differences in execution.',
    steps:[
      'Find calls to create_react_agent in the project.',
      'Use the migration guide to rebuild one small example with create_agent and check the argument mapping.',
      'Replay the same task with fixed tool responses. Compare message order, tool calls, and final state.'
    ],
    impacts:{
      tf:['跨领域发现','You primarily maintain model backends. This migration shows how an application can wrap model calls.','Compare one old and new agent factory example.'],
      pt:['跨领域发现','You focus on training. This guide shows how model outputs can trigger tools in applications.','Follow one tool response on its way back to the model.'],
      ops:['跨领域发现','You run inference services. Understanding how clients orchestrate requests can explain multi-turn traffic in service logs.','Compare a full tool-call trace with the service logs.']
    }
  }
};

function localizedCase(item) {
  return language === 'en' ? {...item, ...englishCases[item.id], date:t(item.date)} : item;
}
