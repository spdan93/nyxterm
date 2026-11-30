// Copyright 2025, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

package cmd

import (
	"fmt"
	"os"

	"github.com/spdan93/nyxterm/pkg/wshrpc"
	"github.com/spdan93/nyxterm/pkg/wshrpc/wshclient"
	"github.com/spf13/cobra"
)

var focusBlockCmd = &cobra.Command{
	Use:     "focusblock [-b {blockid|blocknum|this}]",
	Short:   "focus a block in the current tab",
	Args:    cobra.NoArgs,
	RunE:    focusBlockRun,
	PreRunE: preRunSetupRpcClient,
}

func init() {
	rootCmd.AddCommand(focusBlockCmd)
}

func focusBlockRun(cmd *cobra.Command, args []string) (rtnErr error) {

	tabId := os.Getenv("NYXTERM_TABID")
	if tabId == "" {
		return fmt.Errorf("no tab id specified (set NYXTERM_TABID environment variable)")
	}

	fullORef, err := resolveBlockArg()
	if err != nil {
		return err
	}

	route := fmt.Sprintf("tab:%s", tabId)
	err = wshclient.SetBlockFocusCommand(RpcClient, fullORef.OID, &wshrpc.RpcOpts{
		Route:   route,
		Timeout: 2000,
	})
	if err != nil {
		return fmt.Errorf("focusing block: %v", err)
	}
	return nil
}
