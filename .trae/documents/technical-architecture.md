## 1. 架构设计

```mermaid
flowchart TD
    subgraph "前端"
        A["React 18 + TypeScript"]
        B["文件上传组件"]
        C["证据链可视化"]
        D["矛盾检测 UI"]
    end
    
    subgraph "后端"
        E["Express.js"]
        F["PDF 解析模块 (pdf-parse)"]
        G["LLM API 代理"]
        H["证据链构建服务"]
        I["矛盾检测服务"]
    end
    
    subgraph "外部服务"
        J["本地 LLM API (可配置)"]
    end
    
    A --> B
    A --> C
    A --> D
    B --> F
    C --> H
    D --> I
    F --> G
    G --> J
    H --> G
    I --> G
```

## 2. 技术说明
- 前端：React 18 + TypeScript + TailwindCSS + Vite + Zustand
- 初始化工具：vite-init (react-express-ts 模板)
- 后端：Express.js 4 + TypeScript
- PDF 解析：pdf-parse (基于 pdf.js)
- LLM 集成：可配置的本地 LLM API 代理（兼容 OpenAI 格式）
- 状态管理：Zustand

## 3. 路由定义
| 路由 | 用途 |
|------|------|
| / | 首页，重定向到 /upload |
| /upload | 文件上传页面 |
| /evidence-chain | 证据链可视化页面 |
| /contradictions | 矛盾检测页面 |

## 4. API 定义

### 4.1 文件上传
```typescript
POST /api/upload
Request: multipart/form-data (files: File[])
Response: {
  success: boolean;
  files: Array<{
    id: string;
    name: string;
    size: number;
    status: 'pending' | 'parsing' | 'parsed' | 'error';
  }>;
}
```

### 4.2 解析文件
```typescript
POST /api/parse
Request: { fileIds: string[] }
Response: {
  success: boolean;
  results: Array<{
    fileId: string;
    text: string;
    pages: number;
  }>;
}
```

### 4.3 AI 抽取四要素
```typescript
POST /api/extract
Request: { fileId: string; text: string }
Response: {
  success: boolean;
  facts: Array<{
    id: string;
    who: string;
    when: string;
    what: string;
    evidence: string;
    sourceFile: string;
    sourceType: 'indictment' | 'witness' | 'contract';
    witnessName?: string;
    pageReference?: string;
    originalText: string;
  }>;
}
```

### 4.4 获取证据链
```typescript
GET /api/evidence-chain
Response: {
  success: boolean;
  chain: Array<{
    id: string;
    who: string;
    when: string;
    what: string;
    evidence: string;
    sourceFile: string;
    sourceType: string;
    witnessName?: string;
    pageReference?: string;
    originalText: string;
  }>;
}
```

### 4.5 检测矛盾
```typescript
POST /api/detect-contradictions
Request: { facts: Fact[] }
Response: {
  success: boolean;
  contradictions: Array<{
    id: string;
    type: 'time' | 'location' | 'event';
    description: string;
    factA: { id: string; who: string; when: string; what: string; witnessName: string };
    factB: { id: string; who: string; when: string; what: string; witnessName: string };
    severity: 'high' | 'medium' | 'low';
  }>;
}
```

### 4.6 配置 LLM
```typescript
GET /api/config/llm
Response: { endpoint: string; apiKey: string; model: string }

PUT /api/config/llm
Request: { endpoint: string; apiKey: string; model: string }
Response: { success: boolean }
```

## 5. 服务器架构图

```mermaid
flowchart TD
    A["Controller"] --> B["Service"]
    B --> C["Repository"]
    C --> D["In-Memory Store"]
    B --> E["LLM API Client"]
    E --> F["Configurable Endpoint"]
```

- Controller: 处理 HTTP 请求，文件上传、解析触发、数据获取
- Service: 业务逻辑，PDF 解析、LLM 调用、矛盾检测
- Repository: 数据存储（开发阶段使用内存存储）
- LLM API Client: 封装对本地 LLM API 的调用

## 6. 数据模型

### 6.1 数据模型定义

```mermaid
erDiagram
    UPLOADED_FILE ||--o{ FACT : contains
    FACT }o--|| UPLOADED_FILE : belongs_to
    FACT ||--o| CONTRADICTION : involved_in
    CONTRADICTION ||--o{ FACT : involves

    UPLOADED_FILE {
        string id PK
        string name
        number size
        string status
        string text
        number pages
    }

    FACT {
        string id PK
        string fileId FK
        string who
        string when
        string what
        string evidence
        string sourceType
        string witnessName
        string pageReference
        string originalText
    }

    CONTRADICTION {
        string id PK
        string type
        string description
        string factAId FK
        string factBId FK
        string severity
    }
```

### 6.2 数据定义语言
```sql
-- 开发阶段使用内存存储，以下为逻辑结构参考

-- 上传文件表
CREATE TABLE uploaded_files (
    id VARCHAR PRIMARY KEY,
    name VARCHAR NOT NULL,
    size INTEGER,
    status VARCHAR DEFAULT 'pending',
    text TEXT,
    pages INTEGER
);

-- 事实表（证据链节点）
CREATE TABLE facts (
    id VARCHAR PRIMARY KEY,
    file_id VARCHAR FOREIGN KEY REFERENCES uploaded_files(id),
    who VARCHAR,
    when VARCHAR,
    what TEXT,
    evidence TEXT,
    source_type VARCHAR,
    witness_name VARCHAR,
    page_reference VARCHAR,
    original_text TEXT
);

-- 矛盾表
CREATE TABLE contradictions (
    id VARCHAR PRIMARY KEY,
    type VARCHAR,
    description TEXT,
    fact_a_id VARCHAR FOREIGN KEY REFERENCES facts(id),
    fact_b_id VARCHAR FOREIGN KEY REFERENCES facts(id),
    severity VARCHAR
);
```